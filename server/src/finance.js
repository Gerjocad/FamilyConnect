// Finanzen: nur für Eltern und Admins.
// Jede erwachsene Person trägt Einkommen und eigene Ausgaben ein, dazu kommen die Ausgaben (und Einnahmen, z. B.
// Kindergeld) des gemeinsamen Kontos. Daraus berechnet der Server, wer monatlich wie viel aufs gemeinsame Konto
// überweist: prozentual nach Einkommen, nach dem, was übrig bleibt, oder mit festen Prozenten – plus manuelle
// Zu- oder Abschläge je Person. Beträge sind ganze Cent; vierteljährlich/jährlich wird auf den Monat umgerechnet,
// einmalige Zahlungen (z. B. Urlaub, Klassenfahrt) zählen voll in ihrem Monat – berechnet wird immer für einen Monat.
// Private Ausgaben sieht nur, wem sie gehören (in der Berechnung „nach Rest“ zählen sie trotzdem mit).
//
// Gültigkeit: jeder Eintrag gilt ab `valid_from` bis `valid_until` (JJJJ-MM, leer = unbegrenzt). „Ab März ändern“
// schließt den alten Eintrag im Februar ab und legt einen neuen ab März an – frühere Monate bleiben richtig.
// Vierteljährliche/halbjährliche/jährliche Zahlungen haben einen Abbuchungsmonat (`due_month` 1–12).
// Haushaltsgeld: gemeinsame Ausgaben mit `budget` – darauf werden die echten Einkäufe gebucht (finance_spending);
// was am Monatsende übrig ist, kommt – je Budget wählbar – nach Bestätigung aufs Sparkonto (rest_mode 'savings')
// oder wird auf den nächsten Monat angerechnet (rest_mode 'carry', ab dem Monat carry_since; auch ein Minus). Abhaken (Überweisung, Sparkonto) in finance_checks.
// Extrakonten (finance_savings, nur für ihre Besitzerin/ihren Besitzer sichtbar): monatlich das, was übrig bleibt
// („rest“), oder ein fester Betrag; abgehakt wird der wirklich überwiesene Betrag (saving:<id>),
// Kontostand = Startstand + alle abgehakten Beträge.
import { Router } from 'express';
import { isManager } from './permissions.js';

export const KINDS = ['income', 'expense', 'adjustment'];
export const INTERVALS = { monthly: 1, quarterly: 3, halfyearly: 6, yearly: 12, once: null, plan: null };
const DATE_RE = /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;
/** Raten (interval 'plan'): [{ date: JJJJ-MM-TT, amount }] */
export const scheduleOf = (e) => {
  if (Array.isArray(e.schedule)) return e.schedule;
  try {
    return JSON.parse(e.schedule || '[]');
  } catch {
    return [];
  }
};
const MONTH_RE = /^\d{4}-(0[1-9]|1[0-2])$/;
export const MODES = ['income', 'remaining', 'custom', 'equal_left'];
const MAX_AMOUNT = 100_000_000; // 1 Mio. € in Cent

/** Gilt der Eintrag im Monat `month`? */
export const activeIn = (e, month) => (!e.valid_from || e.valid_from <= month) && (!e.valid_until || month <= e.valid_until);

/** Betrag dieses Eintrags im Monat `month` (JJJJ-MM): einmalig voll in seinem Monat, sonst auf den Monat umgerechnet */
export const monthly = (e, month) => {
  if (!activeIn(e, month)) return 0;
  if (e.interval === 'plan') return scheduleOf(e).filter((p) => p.date.startsWith(month)).reduce((a, p) => a + p.amount, 0);
  return e.interval === 'once' ? (e.month === month ? e.amount : 0) : Math.round(e.amount / INTERVALS[e.interval]);
};

/** Wird die Zahlung in diesem Monat wirklich abgebucht? (vierteljährlich usw. nach Abbuchungsmonat) */
export const dueIn = (e, month) => {
  if (!activeIn(e, month)) return false;
  if (e.interval === 'once') return e.month === month;
  if (e.interval === 'plan') return scheduleOf(e).some((p) => p.date.startsWith(month));
  if (e.interval === 'monthly') return true;
  if (!e.due_month) return false;
  const m = Number(month.slice(5));
  const step = INTERVALS[e.interval];
  return (((m - e.due_month) % step) + step) % step === 0;
};

export const shiftMonth = (month, by) => {
  const d = new Date(Number(month.slice(0, 4)), Number(month.slice(5)) - 1 + by, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
};

const currentMonth = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
};

/** Die Erwachsenen der Familie (Eltern und Admins) */
const participantsOf = (db, familyId) => db.prepare(
  "SELECT u.id, u.name FROM memberships m JOIN users u ON u.id = m.user_id WHERE m.family_id = ? AND m.role IN ('admin', 'parent') ORDER BY m.joined_at, u.id"
).all(familyId);

const settingsOf = (db, familyId) => {
  const row = db.prepare('SELECT mode, shares FROM finance_settings WHERE family_id = ?').get(familyId);
  // Aufteilung ist immer „Gleich viel übrig“ (Entscheidung 01.12.2026); andere Arten nur noch für Tests/Altbestand
  return { mode: row?.mode ?? 'equal_left', shares: JSON.parse(row?.shares ?? '{}') };
};

/**
 * Wer zahlt wie viel aufs gemeinsame Konto (alles pro Monat, in Cent).
 * needed = gemeinsame Ausgaben − gemeinsame Einnahmen; aufgeteilt nach Anteil, danach die manuellen Beträge.
 */
/** Ausgaben von einem privaten Konto: wie zählen sie? */
export const TREATMENTS = ['personal', 'fixed', 'family'];

/**
 * Wer zahlt wie viel aufs gemeinsame Konto (alles pro Monat, in Cent).
 * Familienkosten = Ausgaben des gemeinsamen Kontos − dessen Einnahmen + Familienkosten, die jemand privat zahlt.
 * Aufgeteilt nach dem gewählten Schlüssel; wer Familienkosten schon selbst zahlt, überweist entsprechend weniger.
 * Ausgaben vom privaten Konto zählen je nach `treatment`:
 *   family   – Familienkosten (werden geteilt, dem Zahler angerechnet)
 *   fixed    – eigene Fixkosten (vorab vom Einkommen abgezogen, „fest verplant“)
 *   personal – private Ausgabe (geht vom frei Verfügbaren ab)
 */
export function calculate(entries, people, settings, month = currentMonth()) {
  const sum = (list) => list.reduce((a, e) => a + monthly(e, month), 0);
  const treatment = (e) => (TREATMENTS.includes(e.treatment) ? e.treatment : 'personal');
  const shared = entries.filter((e) => e.owner_id === null);
  const sharedExpenses = sum(shared.filter((e) => e.kind === 'expense'));
  const sharedIncome = sum(shared.filter((e) => e.kind === 'income'));
  const needed = Math.max(0, sharedExpenses - sharedIncome);
  const rows = people.map((p) => {
    const own = entries.filter((e) => e.owner_id === p.id);
    const ownExpenses = own.filter((e) => e.kind === 'expense');
    return {
      user_id: p.id,
      income: sum(own.filter((e) => e.kind === 'income')),
      // private Ausgaben (vom frei Verfügbaren)
      expenses: sum(ownExpenses.filter((e) => treatment(e) === 'personal')),
      fixed: sum(ownExpenses.filter((e) => treatment(e) === 'fixed')),
      family_paid: sum(ownExpenses.filter((e) => treatment(e) === 'family')),
      adjustments: sum(own.filter((e) => e.kind === 'adjustment')),
    };
  });
  // alle Familienkosten zusammen (gemeinsames Konto + privat bezahlte)
  const family = Math.max(0, sharedExpenses - sharedIncome + rows.reduce((a, r) => a + r.family_paid, 0));
  const basis = (r) => {
    if (settings.mode === 'custom') return Math.max(0, Number(settings.shares[r.user_id]) || 0);
    if (settings.mode === 'remaining') return Math.max(0, r.income - r.fixed - r.expenses);
    return Math.max(0, r.income - r.fixed);
  };
  let shareOf;
  let rawPart = (r) => family * shareOf(r);
  if (settings.mode === 'equal_left') {
    // Gleich viel übrig: alle Einkommen zusammen, minus alles Geteilte – der Rest wird gleichmäßig aufgeteilt.
    // Erst danach zieht jeder ab, was er allein zahlt (👤) – das zahlt der andere also nicht mit.
    // Anteil an den geteilten Kosten = eigenes Einkommen − gleicher Rest (kann negativ sein: bekommt etwas ab).
    const each = (rows.reduce((a, r) => a + r.income - r.fixed, 0) - family) / Math.max(1, rows.length);
    const parts = new Map(rows.map((r) => [r.user_id, r.income - r.fixed - each]));
    shareOf = (r) => (family ? parts.get(r.user_id) / family : 1 / rows.length);
    rawPart = (r) => parts.get(r.user_id);
  } else {
    const total = rows.reduce((a, r) => a + basis(r), 0);
    // Ohne Grundlage (noch nichts eingetragen) zu gleichen Teilen
    shareOf = (r) => (total > 0 ? basis(r) / total : 1 / rows.length);
  }
  let assigned = 0;
  const result = rows.map((r, i) => {
    // Rundungsrest bekommt die letzte Person, damit die Summe genau stimmt
    const part = i === rows.length - 1 ? family - assigned : Math.round(rawPart(r));
    assigned += part;
    // was schon privat für die Familie bezahlt wird, muss nicht mehr überwiesen werden (negativ = bekommt zurück)
    const transfer = part - r.family_paid + r.adjustments;
    return { ...r, share: shareOf(r), part, transfer, left: r.income - r.fixed - r.expenses - part - r.adjustments };
  });
  return { month, shared_expenses: sharedExpenses, shared_income: sharedIncome, needed, family, people: result };
}

/** Extrakonten einer Person: Vorschlag im Monat, abgehakter Betrag und Kontostand */
export function savingsOf(db, familyId, userId, summary, month) {
  const accounts = db.prepare('SELECT * FROM finance_savings WHERE family_id = ? AND owner_id = ? ORDER BY id').all(familyId, userId);
  const left = summary.people.find((x) => x.user_id === userId)?.left ?? 0;
  const fixed = accounts.filter((a) => a.mode === 'fixed').reduce((sum, a) => sum + a.amount, 0);
  // „was übrig bleibt“: frei Verfügbares minus feste Sparbeträge, bei mehreren solchen Konten gleich verteilt
  const rests = accounts.filter((a) => a.mode === 'rest').length;
  const restEach = rests ? Math.max(0, Math.floor((left - fixed) / rests)) : 0;
  const total = (key, until) => Number(db.prepare(
    `SELECT COALESCE(SUM(amount), 0) AS t FROM finance_checks WHERE family_id = ? AND key = ?${until ? ' AND month <= ?' : ''}`
  ).get(familyId, key, ...(until ? [until] : [])).t);
  return accounts.map((a) => {
    const key = `saving:${a.id}`;
    const done = db.prepare('SELECT amount FROM finance_checks WHERE family_id = ? AND key = ? AND month = ?').get(familyId, key, month);
    return {
      id: a.id, name: a.name, mode: a.mode, amount: a.amount, start_balance: a.start_balance,
      planned: a.mode === 'fixed' ? a.amount : restEach,
      done: done ? done.amount : null,
      balance: a.start_balance + total(key),
      balance_until: a.start_balance + total(key, month),
    };
  });
}

/**
 * Übertrag aus den Vormonaten je Budget (nur „in den nächsten Monat“): Map entryId → Cent, auch negativ.
 * Budgets gleichen Namens zählen als eins (bei „ab Monat ändern“ entsteht ein neuer Eintrag).
 */
export function budgetCarries(db, familyId, month) {
  const budgets = db.prepare('SELECT * FROM finance_entries WHERE family_id = ? AND budget = 1').all(familyId);
  const spentIn = db.prepare("SELECT COALESCE(SUM(amount), 0) AS s FROM finance_spending WHERE entry_id = ? AND substr(date, 1, 7) = ?");
  const result = new Map();
  for (const e of budgets) {
    if (!activeIn(e, month) || e.rest_mode !== 'carry' || !e.carry_since || e.carry_since >= month) continue;
    const group = budgets.filter((g) => g.title.trim().toLowerCase() === e.title.trim().toLowerCase());
    let carry = 0;
    for (let m = e.carry_since; m < month; m = shiftMonth(m, 1)) {
      const amount = group.reduce((a, g) => a + monthly(g, m), 0);
      if (!amount) continue;
      const spent = group.reduce((a, g) => a + Number(spentIn.get(g.id, m).s), 0);
      carry += amount - spent;
    }
    result.set(e.id, carry);
  }
  return result;
}

export function financeRouter(db, { auth, member, publish }) {
  const router = Router();
  const base = '/api/families/:familyId/finance';
  const managers = (req, res, next) => (isManager(req.role) ? next() : res.status(403).json({ error: 'Finanzen sehen nur Eltern und Admins' }));
  const serialize = (e) => ({ ...e, private: Boolean(e.private), budget: Boolean(e.budget), schedule: e.schedule ? scheduleOf(e) : null });
  const COLS = ['owner_id', 'kind', 'title', 'amount', 'interval', 'month', 'category', 'private', 'valid_from', 'valid_until', 'due_month', 'budget', 'schedule', 'treatment', 'rest_mode', 'carry_since'];
  const insertEntry = (familyId, row, by) => db.prepare(
    `INSERT INTO finance_entries (family_id, ${COLS.join(', ')}, created_by) VALUES (?, ${COLS.map(() => '?').join(', ')}, ?)`
  ).run(familyId, ...COLS.map((c) => row[c]), by).lastInsertRowid;
  const visible = (req) => (e) => !e.private || e.owner_id === req.user.id;

  const parse = (req, existing) => {
    const b = { ...existing, ...req.body };
    const people = participantsOf(db, req.familyId).map((p) => p.id);
    const owner = b.owner_id == null ? null : Number(b.owner_id);
    if (owner !== null && !people.includes(owner)) return { error: 'Unbekannte Person' };
    if (!KINDS.includes(b.kind)) return { error: 'Unbekannte Art' };
    if (b.kind === 'adjustment' && owner === null) return { error: 'Zu- und Abschläge gehören zu einer Person' };
    const title = typeof b.title === 'string' ? b.title.trim().slice(0, 100) : '';
    if (!title) return { error: 'Bitte eine Bezeichnung eingeben' };
    // Raten: Gesamtbetrag = Summe der Raten
    let schedule = null;
    if (b.interval === 'plan') {
      const list = scheduleOf(b);
      if (!list.length || list.length > 120) return { error: 'Bitte mindestens eine Rate eintragen' };
      for (const p of list) {
        if (typeof p?.date !== 'string' || !DATE_RE.test(p.date)) return { error: 'Ungültiges Datum bei einer Rate' };
        if (!Number.isInteger(p.amount) || p.amount <= 0 || p.amount > MAX_AMOUNT) return { error: 'Ungültiger Betrag bei einer Rate' };
      }
      schedule = JSON.stringify(list.map((p) => ({ date: p.date, amount: p.amount })).sort((x, y) => x.date.localeCompare(y.date)));
      b.amount = list.reduce((a, p) => a + p.amount, 0);
    }
    const amount = Number(b.amount);
    if (!Number.isInteger(amount) || Math.abs(amount) > MAX_AMOUNT) return { error: 'Ungültiger Betrag' };
    if (b.interval === 'plan' && b.kind === 'adjustment') return { error: 'Raten gibt es nur bei Einnahmen und Ausgaben' };
    if (amount < 0 && b.kind !== 'adjustment') return { error: 'Der Betrag muss positiv sein' };
    if (!(b.interval in INTERVALS)) return { error: 'Ungültiger Zeitraum' };
    const month = b.interval === 'once' ? b.month : null;
    if (b.interval === 'once' && !(typeof month === 'string' && MONTH_RE.test(month))) return { error: 'Bitte den Monat der Zahlung angeben' };
    // Privat geht nur bei eigenen Ausgaben (Einkommen braucht die Berechnung sichtbar)
    // Familienkosten müssen alle sehen (sie werden geteilt)
    const priv = Boolean(b.private) && b.kind === 'expense' && owner !== null && owner === req.user.id && b.treatment !== 'family';
    const category = typeof b.category === 'string' ? b.category.trim().slice(0, 50) : '';
    const validFrom = b.valid_from || null;
    const validUntil = b.valid_until || null;
    if (validFrom !== null && !MONTH_RE.test(String(validFrom))) return { error: 'Ungültiger Monat bei „gilt ab“' };
    if (validUntil !== null && !MONTH_RE.test(String(validUntil))) return { error: 'Ungültiger Monat bei „endet“' };
    if (validFrom && validUntil && validUntil < validFrom) return { error: '„Endet“ liegt vor „gilt ab“' };
    let due = null;
    if (['quarterly', 'halfyearly', 'yearly'].includes(b.interval) && b.due_month != null && b.due_month !== '') {
      due = Number(b.due_month);
      if (!Number.isInteger(due) || due < 1 || due > 12) return { error: 'Ungültiger Abbuchungsmonat' };
    }
    // Haushaltsgeld (Budget mit echten Einkäufen) nur bei monatlichen Ausgaben des gemeinsamen Kontos
    const budget = Boolean(b.budget) && b.kind === 'expense' && owner === null && b.interval === 'monthly';
    // Ausgaben vom privaten Konto: Familienkosten, eigene Fixkosten oder private Ausgabe
    // Auswahl: „Teilen wir uns“ (family) oder „Zahle ich allein“ (personal)
    const treatment = b.kind === 'expense' && owner !== null ? (b.treatment ?? 'personal') : 'personal';
    if (treatment !== 'family' && treatment !== 'personal') return { error: 'Bitte auswählen, wie die Ausgabe zählt' };
    const plan = b.interval === 'plan';
    // Rest vom Budget: aufs Sparkonto oder in den nächsten Monat – „mitnehmen“ zählt ab dem Monat, in dem es gewählt wurde
    const restMode = budget && b.rest_mode === 'carry' ? 'carry' : 'savings';
    const carrySince = restMode !== 'carry' ? null : existing?.rest_mode === 'carry' && existing.carry_since ? existing.carry_since : currentMonth();
    return { row: { rest_mode: restMode, carry_since: carrySince, owner_id: owner, kind: b.kind, title, amount, interval: b.interval, month, category, private: priv ? 1 : 0,
      valid_from: plan ? null : validFrom, valid_until: plan ? null : validUntil, due_month: due, budget: budget ? 1 : 0, schedule, treatment } };
  };

  const find = (req) => {
    const e = db.prepare('SELECT * FROM finance_entries WHERE family_id = ? AND id = ?').get(req.familyId, Number(req.params.id));
    return e && visible(req)(e) ? e : null;
  };

  router.get(base, auth, member, managers, (req, res) => {
    const people = participantsOf(db, req.familyId);
    const all = db.prepare('SELECT * FROM finance_entries WHERE family_id = ? ORDER BY kind, amount DESC, id').all(req.familyId);
    const settings = settingsOf(db, req.familyId);
    const month = MONTH_RE.test(String(req.query.month)) ? String(req.query.month) : currentMonth();
    const prev = calculate(all, people, settings, shiftMonth(month, -1));
    const spending = db.prepare("SELECT * FROM finance_spending WHERE family_id = ? AND substr(date, 1, 7) = ? ORDER BY date DESC, id DESC").all(req.familyId, month);
    const checks = db.prepare('SELECT key, amount, done_by, done_at FROM finance_checks WHERE family_id = ? AND month = ?').all(req.familyId, month);
    const summary = calculate(all, people, settings, month);
    res.json({
      budget_carry: Object.fromEntries(budgetCarries(db, req.familyId, month)),
      savings: savingsOf(db, req.familyId, req.user.id, summary, month),
      people, settings, entries: all.filter(visible(req)).map(serialize),
      summary,
      previous: { month: prev.month, transfers: Object.fromEntries(prev.people.map((p) => [p.user_id, p.transfer])) },
      spending, checks,
    });
  });

  router.post(`${base}/entries`, auth, member, managers, (req, res) => {
    const { row, error } = parse(req, {});
    if (error) return res.status(400).json({ error });
    const lastInsertRowid = insertEntry(req.familyId, row, req.user.id);
    publish(req.familyId, 'finance');
    res.status(201).json(serialize(db.prepare('SELECT * FROM finance_entries WHERE id = ?').get(lastInsertRowid)));
  });

  router.patch(`${base}/entries/:id`, auth, member, managers, (req, res) => {
    const existing = find(req);
    if (!existing) return res.status(404).json({ error: 'Nicht gefunden' });
    // Auf ein anderes Konto verschieben (z. B. von Cem aufs gemeinsame Konto) dürfen nur Admins
    if (req.body?.owner_id !== undefined && (req.body.owner_id ?? null) !== existing.owner_id && req.role !== 'admin') {
      return res.status(403).json({ error: 'Nur Admins können Einträge auf ein anderes Konto verschieben' });
    }
    const from = req.body?.from_month;
    if (from !== undefined && from !== null && !MONTH_RE.test(String(from))) return res.status(400).json({ error: 'Ungültiger Monat' });
    // „Ab Monat X ändern“: alter Eintrag endet im Vormonat, ab X gilt ein neuer (frühere Monate bleiben richtig)
    const split = from && existing.interval !== 'once' && existing.interval !== 'plan' && from > (existing.valid_from ?? '0000-00') && (!existing.valid_until || from <= existing.valid_until);
    const body = { ...req.body };
    delete body.from_month;
    const { row, error } = parse({ ...req, body: split ? { ...body, valid_from: from } : body }, { ...existing, private: Boolean(existing.private), budget: Boolean(existing.budget) });
    if (error) return res.status(400).json({ error });
    let id = existing.id;
    db.exec('BEGIN');
    try {
      if (split) {
        db.prepare('UPDATE finance_entries SET valid_until = ? WHERE id = ?').run(shiftMonth(from, -1), existing.id);
        id = insertEntry(req.familyId, row, req.user.id);
        // Einkäufe ab dem neuen Monat hängen am neuen Budget
        if (existing.budget) db.prepare('UPDATE finance_spending SET entry_id = ? WHERE entry_id = ? AND substr(date, 1, 7) >= ?').run(id, existing.id, from);
      } else {
        db.prepare(`UPDATE finance_entries SET ${COLS.map((c) => `${c} = ?`).join(', ')} WHERE id = ?`).run(...COLS.map((c) => row[c]), existing.id);
      }
      db.exec('COMMIT');
    } catch (err) {
      db.exec('ROLLBACK');
      throw err;
    }
    publish(req.familyId, 'finance');
    res.json(serialize(db.prepare('SELECT * FROM finance_entries WHERE id = ?').get(id)));
  });

  router.delete(`${base}/entries/:id`, auth, member, managers, (req, res) => {
    const existing = find(req);
    if (!existing) return res.status(404).json({ error: 'Nicht gefunden' });
    db.prepare('DELETE FROM finance_entries WHERE id = ?').run(existing.id);
    publish(req.familyId, 'finance');
    res.status(204).end();
  });

  // Jahresübersicht: 12 Monate ab `from` (JJJJ-MM) – Bedarf, Überweisungen, Haushaltsgeld, Abgehakt
  router.get(`${base}/year`, auth, member, managers, (req, res) => {
    const from = MONTH_RE.test(String(req.query.from)) ? String(req.query.from) : `${currentMonth().slice(0, 4)}-01`;
    const people = participantsOf(db, req.familyId);
    const all = db.prepare('SELECT * FROM finance_entries WHERE family_id = ?').all(req.familyId);
    const settings = settingsOf(db, req.familyId);
    const months = Array.from({ length: 12 }, (_, i) => shiftMonth(from, i));
    const spent = new Map(db.prepare(
      "SELECT substr(date, 1, 7) AS month, SUM(amount) AS total FROM finance_spending WHERE family_id = ? AND substr(date, 1, 7) BETWEEN ? AND ? GROUP BY 1"
    ).all(req.familyId, months[0], months[11]).map((r) => [r.month, r.total]));
    const checks = db.prepare('SELECT month, key, amount FROM finance_checks WHERE family_id = ? AND month BETWEEN ? AND ?').all(req.familyId, months[0], months[11]);
    res.json({
      people,
      months: months.map((month) => {
        const s = calculate(all, people, settings, month);
        const budget = all.filter((e) => e.budget).reduce((a, e) => a + monthly(e, month), 0);
        return {
          month,
          shared_expenses: s.shared_expenses,
          shared_income: s.shared_income,
          needed: s.needed,
          transfers: Object.fromEntries(s.people.map((p) => [p.user_id, p.transfer])),
          left: Object.fromEntries(s.people.map((p) => [p.user_id, p.left])),
          budget,
          spent: spent.get(month) ?? 0,
          checks: checks.filter((c) => c.month === month).map(({ key, amount }) => ({ key, amount })),
        };
      }),
    });
  });

  // Einkauf prüfen (neu oder bearbeitet): { entry_id, date: JJJJ-MM-TT, amount (Cent), note, parts? }
  // parts: einzelne Positionen abziehen (z. B. 10 € Klamotten im Lidl-Einkauf) – auf ein anderes Budget oder auf keins (entry_id null)
  const budgetOf = (familyId, id) => db.prepare('SELECT * FROM finance_entries WHERE family_id = ? AND id = ? AND budget = 1').get(familyId, Number(id));
  const purchase = (familyId, b) => {
    const budget = budgetOf(familyId, b.entry_id);
    if (!budget) return { error: 'Unbekanntes Budget' };
    if (typeof b.date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(b.date)) return { error: 'Ungültiges Datum' };
    const amount = Number(b.amount);
    if (!Number.isInteger(amount) || amount === 0 || Math.abs(amount) > MAX_AMOUNT) return { error: 'Ungültiger Betrag' };
    // „(aus 60,00 €)“ von einer früheren Aufteilung nicht doppeln
    const note = typeof b.note === 'string' ? b.note.trim().replace(/ \(aus [\d.,]+ €\)$/, '').slice(0, 100) : '';
    const parts = Array.isArray(b.parts) ? b.parts : [];
    if (parts.length > 20) return { error: 'Zu viele Positionen' };
    const rows = [];
    for (const p of parts) {
      const cents = Number(p?.amount);
      if (!Number.isInteger(cents) || cents <= 0) return { error: 'Ungültiger Betrag bei einer Position' };
      let target = null;
      if (p.entry_id != null) {
        target = budgetOf(familyId, p.entry_id);
        if (!target) return { error: 'Unbekanntes Budget bei einer Position' };
      }
      rows.push({ target, cents });
    }
    const split = rows.reduce((a, r) => a + r.cents, 0);
    if (parts.length && (amount < 0 || split > amount)) return { error: 'Die Positionen sind zusammen mehr als der Einkauf' };
    const from = rows.length ? `${note || 'Einkauf'} (aus ${(amount / 100).toFixed(2).replace('.', ',')} €)`.slice(0, 100) : note;
    return { budget, date: b.date, amount, rest: amount - split, note: rows.length ? from : note, from, rows };
  };
  const transaction = (fn) => {
    db.exec('BEGIN');
    try {
      const out = fn();
      db.exec('COMMIT');
      return out;
    } catch (err) {
      db.exec('ROLLBACK');
      throw err;
    }
  };
  const insertSpending = db.prepare('INSERT INTO finance_spending (family_id, entry_id, date, amount, note, created_by) VALUES (?, ?, ?, ?, ?, ?)');

  // Haushaltsgeld: echte Einkäufe auf ein Budget buchen
  router.post(`${base}/spending`, auth, member, managers, (req, res) => {
    const p = purchase(req.familyId, req.body ?? {});
    if (p.error) return res.status(400).json({ error: p.error });
    const mainId = transaction(() => {
      const id = p.rest !== 0 ? insertSpending.run(req.familyId, p.budget.id, p.date, p.rest, p.note, req.user.id).lastInsertRowid : null;
      for (const r of p.rows) if (r.target) insertSpending.run(req.familyId, r.target.id, p.date, r.cents, p.from, req.user.id);
      return id;
    });
    publish(req.familyId, 'finance');
    res.status(201).json(mainId ? db.prepare('SELECT * FROM finance_spending WHERE id = ?').get(mainId) : null);
  });

  // Einkauf nachträglich ändern: Betrag, Notiz, Datum, Budget – und/oder Positionen abziehen (wie beim Eintragen)
  router.put(`${base}/spending/:id`, auth, member, managers, (req, res) => {
    const existing = db.prepare('SELECT * FROM finance_spending WHERE family_id = ? AND id = ?').get(req.familyId, Number(req.params.id));
    if (!existing) return res.status(404).json({ error: 'Einkauf nicht gefunden' });
    const p = purchase(req.familyId, { entry_id: existing.entry_id, date: existing.date, note: existing.note, ...req.body });
    if (p.error) return res.status(400).json({ error: p.error });
    transaction(() => {
      if (p.rest === 0) db.prepare('DELETE FROM finance_spending WHERE id = ?').run(existing.id);
      else db.prepare('UPDATE finance_spending SET entry_id = ?, date = ?, amount = ?, note = ? WHERE id = ?').run(p.budget.id, p.date, p.rest, p.note, existing.id);
      for (const r of p.rows) if (r.target) insertSpending.run(req.familyId, r.target.id, p.date, r.cents, p.from, req.user.id);
    });
    publish(req.familyId, 'finance');
    res.json(p.rest === 0 ? null : db.prepare('SELECT * FROM finance_spending WHERE id = ?').get(existing.id));
  });

  router.delete(`${base}/spending/:id`, auth, member, managers, (req, res) => {
    const { changes } = db.prepare('DELETE FROM finance_spending WHERE family_id = ? AND id = ?').run(req.familyId, Number(req.params.id));
    publish(req.familyId, 'finance');
    res.status(changes ? 204 : 404).end();
  });

  // Abhaken: { month, key: 'transfer:<userId>' | 'savings', done, amount }
  router.put(`${base}/checks`, auth, member, managers, (req, res) => {
    const { month, key, done } = req.body ?? {};
    if (!MONTH_RE.test(String(month)) || typeof key !== 'string' || !/^(transfer:\d+|savings|saving:\d+)$/.test(key)) return res.status(400).json({ error: 'Ungültig' });
    // Extrakonten hakt nur ab, wem sie gehören
    if (key.startsWith('saving:') && !db.prepare('SELECT 1 FROM finance_savings WHERE family_id = ? AND id = ? AND owner_id = ?').get(req.familyId, Number(key.slice(7)), req.user.id))
      return res.status(404).json({ error: 'Konto nicht gefunden' });
    if (done) {
      const amount = Number.isInteger(req.body.amount) ? req.body.amount : 0;
      db.prepare(`INSERT INTO finance_checks (family_id, month, key, amount, done_by) VALUES (?, ?, ?, ?, ?)
        ON CONFLICT (family_id, month, key) DO UPDATE SET amount = excluded.amount, done_by = excluded.done_by, done_at = datetime('now')`)
        .run(req.familyId, month, key, amount, req.user.id);
    } else {
      db.prepare('DELETE FROM finance_checks WHERE family_id = ? AND month = ? AND key = ?').run(req.familyId, month, key);
    }
    publish(req.familyId, 'finance');
    res.status(204).end();
  });

  // Extrakonten: nur die eigenen. { name, mode?: 'rest' | 'fixed', amount?, start_balance? } (Cent)
  const savingFields = (b, current) => {
    const next = { ...current };
    if (b.name !== undefined) {
      if (typeof b.name !== 'string' || !b.name.trim()) return { error: 'Bitte einen Namen angeben' };
      next.name = b.name.trim().slice(0, 50);
    }
    if (b.mode !== undefined) {
      if (!['rest', 'fixed'].includes(b.mode)) return { error: 'Ungültige Auswahl' };
      next.mode = b.mode;
    }
    if (b.amount !== undefined) {
      if (!Number.isInteger(b.amount) || b.amount < 0 || b.amount > MAX_AMOUNT) return { error: 'Ungültiger Betrag' };
      next.amount = b.amount;
    }
    if (b.start_balance !== undefined) {
      if (!Number.isInteger(b.start_balance) || Math.abs(b.start_balance) > MAX_AMOUNT * 100) return { error: 'Ungültiger Kontostand' };
      next.start_balance = b.start_balance;
    }
    return { row: next };
  };
  const ownSaving = (req) => db.prepare('SELECT * FROM finance_savings WHERE family_id = ? AND id = ? AND owner_id = ?')
    .get(req.familyId, Number(req.params.id), req.user.id);
  router.post(`${base}/savings`, auth, member, managers, (req, res) => {
    const { row, error } = savingFields(req.body ?? {}, { name: '', mode: 'fixed', amount: 0, start_balance: 0 });
    if (error || !row.name) return res.status(400).json({ error: error ?? 'Bitte einen Namen angeben' });
    const { lastInsertRowid } = db.prepare('INSERT INTO finance_savings (family_id, owner_id, name, mode, amount, start_balance) VALUES (?, ?, ?, ?, ?, ?)')
      .run(req.familyId, req.user.id, row.name, row.mode, row.amount, row.start_balance);
    publish(req.familyId, 'finance');
    res.status(201).json({ id: Number(lastInsertRowid), ...row });
  });
  router.put(`${base}/savings/:id`, auth, member, managers, (req, res) => {
    const current = ownSaving(req);
    if (!current) return res.status(404).json({ error: 'Konto nicht gefunden' });
    const { row, error } = savingFields(req.body ?? {}, current);
    if (error) return res.status(400).json({ error });
    db.prepare('UPDATE finance_savings SET name = ?, mode = ?, amount = ?, start_balance = ? WHERE id = ?')
      .run(row.name, row.mode, row.amount, row.start_balance, current.id);
    publish(req.familyId, 'finance');
    res.status(204).end();
  });
  router.delete(`${base}/savings/:id`, auth, member, managers, (req, res) => {
    const current = ownSaving(req);
    if (!current) return res.status(404).json({ error: 'Konto nicht gefunden' });
    db.prepare('DELETE FROM finance_savings WHERE id = ?').run(current.id);
    db.prepare('DELETE FROM finance_checks WHERE family_id = ? AND key = ?').run(req.familyId, `saving:${current.id}`);
    publish(req.familyId, 'finance');
    res.status(204).end();
  });

  // { mode, shares: { [userId]: Prozent } }
  router.put(`${base}/settings`, auth, member, managers, (req, res) => {
    const mode = req.body?.mode;
    if (!MODES.includes(mode)) return res.status(400).json({ error: 'Unbekannte Aufteilung' });
    const people = participantsOf(db, req.familyId).map((p) => p.id);
    const shares = {};
    for (const [id, value] of Object.entries(req.body?.shares ?? {})) {
      const n = Number(value);
      if (people.includes(Number(id)) && Number.isFinite(n) && n >= 0 && n <= 100) shares[id] = n;
    }
    db.prepare('INSERT INTO finance_settings (family_id, mode, shares) VALUES (?, ?, ?) ON CONFLICT (family_id) DO UPDATE SET mode = excluded.mode, shares = excluded.shares')
      .run(req.familyId, mode, JSON.stringify(shares));
    publish(req.familyId, 'finance');
    res.json(settingsOf(db, req.familyId));
  });

  return router;
}
