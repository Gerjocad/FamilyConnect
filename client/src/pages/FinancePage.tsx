import { useCallback, useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { api } from '../api';
import { Avatar } from '../components/Avatar';
import { Icon } from '../components/Icon';
import { Modal } from '../components/Modal';
import { SpendingChart, YearOverview, useWide } from '../components/FinanceDesktop';
import { useAsync } from '../components/useAsync';
import { PurchaseParts, partsForServer, type PurchasePart } from '../components/PurchaseParts';
import {
  INTERVAL_LABELS, MONTH_NAMES, TREATMENT_LABELS, activeIn, dueIn, euro, monthName, parseEuro, perMonth, shiftMonth, thisMonth, useFinance,
  type FinanceEntry, type FinanceInterval, type FinanceSavings, type FinanceSpending, type FinanceKind, type FinanceState, type Treatment,
} from '../finance';
import { onLiveChange } from '../live';
import { usePermissions } from '../permissions';
import { useFamily } from '../session';

const SHORT_MONTH = (month: string) => monthName(month).split(' ')[0];
const KIND_TITLES: Record<FinanceKind, string> = { income: 'Einnahme', expense: 'Ausgabe', adjustment: 'Manueller Betrag' };
const SUGGESTIONS: Record<string, string[]> = {
  shared_expense: ['Lebensmittel', 'Drogerie', 'Miete', 'Nebenkosten', 'Strom', 'Internet & Handy', 'Lebensmittel', 'Versicherungen', 'Auto', 'Kita / Schule', 'Rundfunkbeitrag', 'Streaming', 'Sparen'],
  shared_income: ['Kindergeld', 'Elterngeld', 'Mieteinnahmen'],
  income: ['Gehalt', 'Nebenjob', 'Elterngeld'],
  expense: ['Handy', 'Fitnessstudio', 'Kredit', 'Auto', 'Hobby', 'Sparen'],
  adjustment: ['Tankgeld', 'Ausgleich', 'Zahlt Miete direkt', 'Extra fürs Sparen'],
};

type Draft = { entry?: FinanceEntry; owner_id: number | null; kind: FinanceKind; budget?: boolean };

/** Finanzen: persönliche und gemeinsame Einnahmen/Ausgaben → wer überweist wie viel aufs gemeinsame Konto */
export function FinancePage() {
  const { isManager } = usePermissions();
  const [month, setMonth] = useState(thisMonth);
  const finance = useFinance(month);
  const [draft, setDraft] = useState<Draft | null>(null);
  // am PC: mehrspaltig, mit Jahresübersicht, Grafik und Export
  const wide = useWide();

  if (!isManager) {
    return <div className="page narrow"><header className="page-header"><h1>Finanzen</h1></header><p className="muted">Die Finanzen sehen nur Eltern und Admins.</p></div>;
  }
  const { state } = finance;
  return (
    <div className={`page finance-page ${wide ? 'wide' : 'narrow'}`}>
      <header className="page-header"><h1>Finanzen</h1></header>
      {finance.error && <p className="error">{finance.error}</p>}
      <PayBanner />
      {state && (
        <div className="finance-top">
          <OverviewCard state={state} month={month} onMonth={setMonth} />
          {wide && <YearOverview month={month} onPick={setMonth} state={state} />}
        </div>
      )}
      {state && (
        <div className="finance-grid">
          <TransferCard state={state} onCheck={finance.setCheck} />
          <SavingsCard state={state} month={month} onCheck={finance.setCheck} onAdd={finance.addSavings} onSave={finance.setSavings} onRemove={finance.removeSavings} />
          <BudgetCard state={state} month={month} onAdd={finance.addSpending} onUpdate={finance.updateSpending} onRemove={finance.removeSpending} onCheck={finance.setCheck} onEdit={setDraft} />
          <DueCard state={state} month={month} />
          {wide && <SpendingChart state={state} month={month} />}
          <EntryGroupCard
            title="Gemeinsames Konto"
            icon="🏦"
            state={state}
            owner={null}
            groups={[
              { kind: 'expense', label: 'Ausgaben vom gemeinsamen Konto' },
              { kind: 'income', label: 'Einnahmen aufs gemeinsame Konto (z. B. Kindergeld)' },
            ]}
            month={month}
            footer={<>
              Muss im {SHORT_MONTH(month)} drauf: <strong>{euro(state.summary.needed)}</strong>
              {state.summary.family !== state.summary.needed && (
                <small className="muted"><br />Gemeinsame Kosten insgesamt {euro(state.summary.family)} – davon {euro(state.summary.family - state.summary.needed)} vom eigenen Konto bezahlt (🤝)</small>
              )}
            </>}
            onEdit={setDraft}
          />
          {state.people.map((p) => {
            const s = state.summary.people.find((x) => x.user_id === p.id);
            return (
              <EntryGroupCard
                key={p.id}
                title={p.name}
                personId={p.id}
                state={state}
                owner={p.id}
                month={month}
                groups={[
                  { kind: 'income', label: 'Einkommen (netto)' },
                  { kind: 'expense', label: 'Ausgaben vom eigenen Konto' },
                  { kind: 'adjustment', label: 'Manuell aufs gemeinsame Konto (+ mehr / − weniger)' },
                ]}
                footer={s && (
                  <span className="finance-breakdown">
                    <span>Einkommen <b>{euro(s.income)}</b></span>
                    {s.expenses > 0 && <span>− 👤 eigene Ausgaben (allein) <b>{euro(s.expenses)}</b></span>}
                    <span>− 🤝 Anteil gemeinsame Kosten <b>{euro(s.part)}</b>{s.family_paid > 0 && <small className="muted"> (davon {euro(s.family_paid)} selbst bezahlt)</small>}</span>
                    {s.adjustments !== 0 && <span>{s.adjustments > 0 ? '−' : '+'} manuell <b>{euro(Math.abs(s.adjustments))}</b></span>}
                    <span className="finance-free">= frei verfügbar im {SHORT_MONTH(month)} <strong className={s.left < 0 ? 'negative' : ''}>{euro(s.left)}</strong></span>
                  </span>
                )}
                onEdit={setDraft}
              />
            );
          })}
        </div>
      )}
      {draft && state && (
        <EntryForm
          draft={draft}
          state={state}
          onClose={() => setDraft(null)}
          month={month}
          onSave={(data) => finance.save(data, draft.entry?.id)}
          onDelete={draft.entry ? () => finance.remove(draft.entry!.id) : undefined}
        />
      )}
    </div>
  );
}

interface PayMonth { month: string; needed: number; transfers: Record<string, number>; checks: { key: string; amount: number }[] }

/** Ganz oben: wie viel jeder mit seinem Gehalt aufs gemeinsame Konto überweist (Gehalt Dezember → für Januar) */
function PayBanner() {
  const { family, member } = useFamily();
  // ab Monatsmitte geht es ums Gehalt dieses Monats, also um die Überweisung für den nächsten Monat
  const [pay, setPay] = useState(() => (new Date().getDate() >= 15 ? shiftMonth(thisMonth(), 1) : thisMonth()));
  const [data, setData] = useState<{ people: { id: number; name: string }[]; months: PayMonth[] } | null>(null);
  const { run, error } = useAsync();
  const base = `/families/${family.id}/finance`;
  const load = useCallback(() => api<{ people: { id: number; name: string }[]; months: PayMonth[] }>(`${base}/year?from=${pay}&count=1`).then(setData, () => undefined), [base, pay]);
  useEffect(() => {
    void load();
    return onLiveChange((r) => r === 'finance' && void load());
  }, [load]);
  const m = data?.months[0];
  if (!data || !m || m.month !== pay) return null;
  const sum = data.people.reduce((a, p) => a + Math.max(0, m.transfers[p.id] ?? 0), 0);
  return (
    <section className="card pay-banner">
      <header className="section-header">
        <h2>💸 Mit dem Gehalt von {SHORT_MONTH(shiftMonth(pay, -1))} überweisen</h2>
        <span className="muted">für {monthName(pay)}</span>
        <span className="spacer" />
        <div className="month-switch">
          <button type="button" className="icon-button" aria-label="Voriger Monat" onClick={() => setPay(shiftMonth(pay, -1))}><Icon name="left" size={18} /></button>
          <button type="button" className="icon-button" aria-label="Nächster Monat" onClick={() => setPay(shiftMonth(pay, 1))}><Icon name="right" size={18} /></button>
        </div>
      </header>
      <ul className="pay-list">
        {data.people.map((p) => {
          const amount = m.transfers[p.id] ?? 0;
          const key = `transfer:${p.id}`;
          const done = m.checks.some((c) => c.key === key);
          const who = member(p.id);
          return (
            <li key={p.id} className={done ? 'done' : ''}>
              {who && <Avatar member={who} size={44} />}
              <span className="pay-who">
                <strong>{p.name.split(' ')[0]}</strong>
                <small className="muted">{amount >= 0 ? 'aufs gemeinsame Konto' : 'bekommt vom gemeinsamen Konto'}</small>
              </span>
              <span className="pay-amount">{euro(Math.abs(amount))}</span>
              <label className="checkbox transfer-check">
                <input type="checkbox" checked={done}
                  onChange={(e) => void run(async () => { await api(`${base}/checks`, { method: 'PUT', body: { month: pay, key, done: e.target.checked, amount } }); await load(); })} /> überwiesen
              </label>
            </li>
          );
        })}
      </ul>
      <small className="hint">Zusammen {euro(sum)} – davon werden im {SHORT_MONTH(pay)} die gemeinsamen Kosten ({euro(m.needed)}) bezahlt.</small>
      {error && <p className="error">{error}</p>}
    </section>
  );
}

function TransferCard({ state, onCheck }: {
  state: FinanceState;
  onCheck(key: string, done: boolean, amount?: number): Promise<unknown>;
}) {
  const { member } = useFamily();
  const { summary } = state;
  const { run, error } = useAsync();
  return (
    <section className="card transfer-card">
      <h2>Aufteilung · Überweisungen aufs gemeinsame Konto</h2>
      <p className="muted transfer-needed">
        {euro(summary.shared_expenses)} Ausgaben{summary.shared_income > 0 && <> − {euro(summary.shared_income)} Einnahmen</>} = <strong>{euro(summary.needed)}</strong>
      </p>
      <p className="hint">So wird gerechnet: beide Einkommen zusammen − alles Geteilte (🤝) = Rest, der Rest wird halbiert. Erst danach zieht jeder ab, was er allein zahlt (👤).</p>
      {state.people.length === 0 && <p className="muted">Noch keine Eltern oder Admins in der Familie.</p>}
      <ul className="transfer-list">
        {summary.people.map((p) => {
          const m = member(p.user_id);
          const key = `transfer:${p.user_id}`;
          const done = state.checks.find((c) => c.key === key);
          const before = state.previous.transfers[p.user_id];
          return (
            <li key={p.user_id} className={done ? 'done' : ''}>
              {m && <Avatar member={m} size={40} />}
              <div className="transfer-main">
                <strong>{m?.name.split(' ')[0]}</strong>
                <small className="muted">
                  Anteil an den gemeinsamen Kosten {euro(p.part)}
                  {p.family_paid > 0 && <> − {euro(p.family_paid)} zahlt {m?.name.split(' ')[0]} selbst</>}
                  {p.adjustments !== 0 && <> {p.adjustments > 0 ? '+' : '−'} {euro(Math.abs(p.adjustments))} manuell</>}
                </small>
              </div>
              <span className="transfer-side">
                <span className="transfer-amount">{p.transfer >= 0 ? euro(p.transfer) : <small className="transfer-back">bekommt {euro(-p.transfer)} vom gemeinsamen Konto</small>}</span>
                {before !== undefined && before !== p.transfer && (
                  <small className="transfer-change">vorher {euro(before)} – Dauerauftrag anpassen</small>
                )}
                <label className="checkbox transfer-check">
                  <input type="checkbox" checked={Boolean(done)} onChange={(e) => void run(() => onCheck(key, e.target.checked, p.transfer))} /> überwiesen
                </label>
              </span>
            </li>
          );
        })}
      </ul>
      {summary.people.length > 0 && (() => {
        const sum = summary.people.reduce((acc, p) => acc + p.transfer, 0);
        const diff = sum - summary.needed;
        return (
          <p className={`transfer-sum ${diff < 0 ? 'short' : ''}`}>
            Zusammen {euro(sum)}
            {diff < 0 && <> · <strong>{euro(-diff)} fehlen</strong> auf dem Konto (manuelle Abzüge)</>}
            {diff > 0 && <> · {euro(diff)} mehr als nötig – bleibt als Puffer</>}
          </p>
        );
      })()}
      {error && <p className="error">{error}</p>}
    </section>
  );
}

function EntryGroupCard({ title, icon, personId, state, owner, month, groups, footer, onEdit }: {
  title: string;
  /** angezeigter Monat (JJJJ-MM) */
  month: string;
  icon?: string;
  personId?: number;
  state: FinanceState;
  owner: number | null;
  groups: { kind: FinanceKind; label: string }[];
  footer?: ReactNode;
  onEdit(d: Draft): void;
}) {
  const { member } = useFamily();
  const m = personId ? member(personId) : undefined;
  return (
    <section className="card finance-card">
      <header className="section-header">
        {m ? <Avatar member={m} size={28} /> : <span className="finance-icon" aria-hidden>{icon}</span>}
        <h2>{title}</h2>
      </header>
      {groups.map((g) => {
        // einmalige Zahlungen nur in ihrem Monat
        const items = state.entries.filter((e) => e.owner_id === owner && e.kind === g.kind && activeIn(e, month)
          && (e.interval !== 'once' || e.month === month) && (e.interval !== 'plan' || perMonth(e, month) > 0));
        const plansLater = state.entries.filter((e) => e.owner_id === owner && e.kind === g.kind && e.interval === 'plan' && perMonth(e, month) === 0 && (e.schedule ?? []).some((p) => p.date.slice(0, 7) > month));
        const upcoming = state.entries.filter((e) => e.owner_id === owner && e.kind === g.kind && e.interval !== 'once' && e.valid_from && e.valid_from > month);
        const total = items.reduce((a, e) => a + perMonth(e, month), 0);
        const later = state.entries.filter((e) => e.owner_id === owner && e.kind === g.kind && e.interval === 'once' && e.month! > month && activeIn(e, e.month!));
        return (
          <div key={g.kind} className="finance-group">
            <h3>
              <span>{g.label}</span>
              {items.length > 0 && <span className="finance-total">{euro(total)}</span>}
            </h3>
            <ul className="finance-list">
              {items.map((e) => (
                <li key={e.id}>
                  <button type="button" className="finance-row" onClick={() => onEdit({ entry: e, owner_id: owner, kind: g.kind })}>
                    <span className="finance-title">
                      {e.title}{e.private && <span className="badge private-badge">🔒 nur ich</span>}
                      {e.owner_id !== null && e.kind === 'expense' && <span className={`badge treatment-badge t-${e.treatment}`}>{TREATMENT_LABELS[e.treatment ?? 'personal'].icon} {TREATMENT_LABELS[e.treatment ?? 'personal'].label}</span>}{e.budget && <span className="badge private-badge">🛒 Budget</span>}
                      {e.interval === 'once' && <small className="muted">einmalig im {monthName(e.month!)}</small>}
                      {e.interval !== 'monthly' && e.interval !== 'once' && (
                        <small className="muted">{euro(e.amount)} {INTERVAL_LABELS[e.interval]}{e.due_month ? `, abgebucht im ${MONTH_NAMES[e.due_month - 1]}` : ''}</small>
                      )}
                      {e.interval === 'plan' && <small className="muted">{planText(e, month)}</small>}
                      {e.valid_from === month && <small className="finance-new">neu ab {SHORT_MONTH(month)}</small>}
                      {e.valid_until && <small className="muted">bis {monthName(e.valid_until)}</small>}
                    </span>
                    <span className={`finance-amount ${e.amount < 0 ? 'negative' : ''}`}>{euro(perMonth(e, month))}</span>
                  </button>
                  {e.budget && <BudgetPurchases entry={e} state={state} />}
                </li>
              ))}
            </ul>
            {plansLater.length > 0 && (
              <p className="hint finance-later">
                Raten später: {plansLater.map((e) => `${e.title} ab ${new Date(e.schedule!.find((p) => p.date.slice(0, 7) > month)!.date).toLocaleDateString('de-DE')}`).join(' · ')}
              </p>
            )}
            {upcoming.length > 0 && (
              <p className="hint finance-later">
                Kommt noch: {upcoming.sort((a, b) => a.valid_from!.localeCompare(b.valid_from!)).map((e) => `${e.title} ab ${monthName(e.valid_from!)} (${euro(e.amount)} ${INTERVAL_LABELS[e.interval]})`).join(' · ')}
              </p>
            )}
            {later.length > 0 && (
              <p className="hint finance-later">
                Später einmalig: {later.sort((a, b) => a.month!.localeCompare(b.month!)).map((e) => `${e.title} (${monthName(e.month!)}, ${euro(e.amount)})`).join(' · ')}
              </p>
            )}
            <button type="button" className="link-button" onClick={() => onEdit({ owner_id: owner, kind: g.kind })}>
              <Icon name="plus" size={14} /> {KIND_TITLES[g.kind]}
            </button>
          </div>
        );
      })}
      {footer && <p className="finance-footer">{footer}</p>}
    </section>
  );
}

function EntryForm({ draft, state, month: shownMonth, onSave, onDelete, onClose }: {
  draft: Draft;
  state: FinanceState;
  /** gerade angezeigter Monat – Vorschlag für „gilt ab“ und einmalige Zahlungen */
  month: string;
  onSave(data: Partial<FinanceEntry> & { from_month?: string }): Promise<unknown>;
  onDelete?(): Promise<unknown>;
  onClose(): void;
}) {
  const { user } = useFamily();
  const { isAdmin } = usePermissions();
  const { entry, kind } = draft;
  // Admins können Einträge auf ein anderes Konto verschieben (z. B. aufs gemeinsame Konto)
  const [owner, setOwner] = useState<number | null>(draft.owner_id);
  const moved = Boolean(entry && owner !== entry.owner_id);
  const [title, setTitle] = useState(entry?.title ?? '');
  const [amount, setAmount] = useState(entry ? (Math.abs(entry.amount) / 100).toFixed(2).replace('.', ',') : '');
  const [minus, setMinus] = useState(Boolean(entry && entry.amount < 0));
  const [interval, setFrequency] = useState<FinanceInterval>(entry?.interval ?? 'monthly');
  const [payMonth, setPayMonth] = useState(entry?.month ?? shownMonth);
  const [dueMonth, setDueMonth] = useState(entry?.due_month ?? Number(shownMonth.slice(5)));
  const [priv, setPriv] = useState(entry?.private ?? false);
  const [treatment, setTreatment] = useState<Treatment>(entry?.treatment ?? 'personal');
  const [budget, setBudget] = useState(entry?.budget ?? draft.budget ?? false);
  const [restMode, setRestMode] = useState<'savings' | 'carry'>(entry?.rest_mode ?? 'savings');
  const [rates, setRates] = useState<{ date: string; amount: string }[]>(
    entry?.schedule?.map((p) => ({ date: p.date, amount: (p.amount / 100).toFixed(2).replace('.', ',') })) ?? [{ date: `${shownMonth}-01`, amount: '' }],
  );
  // neu: gilt ab; bestehend: Änderung gilt ab
  const [from, setFrom] = useState(entry ? shownMonth : shownMonth);
  const [until, setUntil] = useState(entry?.valid_until ?? '');
  const [ending, setEnding] = useState(false);
  const { busy, error, run } = useAsync();
  const planRates = rates.map((x) => ({ date: x.date, amount: parseEuro(x.amount) }));
  const planOk = planRates.length > 0 && planRates.every((x) => x.date && x.amount !== null && x.amount > 0);
  const cents = interval === 'plan' ? (planOk ? planRates.reduce((a, x) => a + (x.amount ?? 0), 0) : null) : parseEuro(amount);
  const whose = draft.owner_id === null ? 'gemeinsames Konto' : state.people.find((p) => p.id === draft.owner_id)?.name.split(' ')[0];
  const accountName = (id: number | null) => (id === null ? 'Gemeinsames Konto' : state.people.find((p) => p.id === id)?.name ?? '');
  const suggestions = SUGGESTIONS[owner === null ? `shared_${kind}` : kind] ?? [];
  const periodic = interval === 'quarterly' || interval === 'halfyearly' || interval === 'yearly';
  // Änderung ab einem späteren Monat als dem Beginn → alter Betrag bleibt für die Monate davor
  const splits = Boolean(entry && interval !== 'once' && from > (entry.valid_from ?? '0000-00'));

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (cents === null) return;
    void run(async () => {
      const data: Partial<FinanceEntry> & { from_month?: string } = {
        owner_id: owner, kind, title, amount: (minus ? -1 : 1) * Math.abs(cents), interval,
        month: interval === 'once' ? payMonth : null,
        due_month: periodic ? dueMonth : null,
        private: priv && treatment !== 'family',
        treatment: owner !== null && kind === 'expense' ? treatment : 'personal',
        budget: owner === null && kind === 'expense' && interval === 'monthly' && budget,
        rest_mode: restMode,
        valid_until: until || null,
        schedule: interval === 'plan' ? planRates.map((x) => ({ date: x.date, amount: x.amount! })) : null,
      };
      if (!entry) data.valid_from = interval === 'once' || interval === 'plan' ? null : from;
      else if (splits) data.from_month = from;
      await onSave(data);
      onClose();
    });
  };
  const endEntry = () => void run(async () => {
    await onSave({ valid_until: shiftMonth(from, -1) });
    onClose();
  });

  return (
    <Modal title={`${KIND_TITLES[kind]} · ${whose}`} onClose={onClose}>
      <form className="form" onSubmit={submit}>
        <label>
          Bezeichnung
          <input value={title} onChange={(e) => setTitle(e.target.value)} list="finance-suggestions" required maxLength={100} autoFocus={!entry} />
          <datalist id="finance-suggestions">{suggestions.map((x) => <option key={x} value={x} />)}</datalist>
        </label>
        {((!entry && kind !== 'adjustment') || (entry && isAdmin)) && (
          <label>
            {kind === 'expense' ? 'Abgebucht von' : kind === 'income' ? 'Geht ein auf' : 'Konto'}
            <select value={owner ?? ''} onChange={(e) => setOwner(e.target.value === '' ? null : Number(e.target.value))}>
              {kind !== 'adjustment' && <option value="">🏦 Gemeinsames Konto</option>}
              {state.people.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
          </label>
        )}
        {moved && (
          <p className="hint">
            Wird von „{accountName(entry!.owner_id)}“ nach „{accountName(owner)}“ verschoben
            {entry!.interval !== 'once' && entry!.interval !== 'plan' ? ` – ab ${monthName(from)} (bei „Änderung gilt ab“ einstellbar; die Monate davor bleiben beim alten Konto)` : ''}.
          </p>
        )}
        {kind === 'adjustment' && (
          <div className="segmented">
            <button type="button" className={!minus ? 'active' : ''} onClick={() => setMinus(false)}>+ zahlt mehr</button>
            <button type="button" className={minus ? 'active' : ''} onClick={() => setMinus(true)}>− zahlt weniger</button>
          </div>
        )}
        <div className="row">
          {interval !== 'plan' && (
            <label>
              {budget ? 'Budget im Monat in €' : 'Betrag in €'}
              <input value={amount} onChange={(e) => setAmount(e.target.value)} inputMode="decimal" placeholder="0,00" required />
            </label>
          )}
          <label>
            Wie oft
            <select value={interval} onChange={(e) => setFrequency(e.target.value as FinanceInterval)}>
              {(Object.keys(INTERVAL_LABELS) as FinanceInterval[]).map((i) => <option key={i} value={i}>{INTERVAL_LABELS[i]}</option>)}
            </select>
          </label>
        </div>
        {interval !== 'plan' && amount && cents === null && <p className="error">Bitte einen Betrag wie 12,50 eingeben</p>}
        {interval === 'plan' && <RatesEditor rates={rates} onChange={setRates} />}
        {interval === 'once' && (
          <label>
            In welchem Monat?
            <input type="month" value={payMonth} onChange={(e) => e.target.value && setPayMonth(e.target.value)} required />
          </label>
        )}
        {periodic && (
          <label>
            {interval === 'yearly' ? 'Abgebucht im' : 'Abgebucht im (erstes Mal im Jahr)'}
            <select value={dueMonth} onChange={(e) => setDueMonth(Number(e.target.value))}>
              {MONTH_NAMES.map((n, i) => <option key={n} value={i + 1}>{n}</option>)}
            </select>
          </label>
        )}
        {cents !== null && periodic && (
          <p className="hint">= {euro(Math.round(Math.abs(cents) / ({ quarterly: 3, halfyearly: 6, yearly: 12 } as Record<string, number>)[interval]))} im Monat zurücklegen{interval !== 'yearly' && ` · abgebucht im ${dueMonthsText(interval, dueMonth)}`}</p>
        )}
        {owner === null && kind === 'expense' && interval === 'monthly' && (
          <label className="checkbox">
            <input type="checkbox" checked={budget} onChange={(e) => setBudget(e.target.checked)} /> Budget (wie Lebensmittel): Ausgaben im Monat eintragen
          </label>
        )}
        {owner === null && kind === 'expense' && interval === 'monthly' && budget && (
          <div className="field">
            <span>Was am Monatsende übrig ist</span>
            <label className={`treatment-option ${restMode === 'savings' ? 'on' : ''}`}><input type="radio" checked={restMode === 'savings'} onChange={() => setRestMode('savings')} />
              <span><b>🐷 Aufs Sparkonto</b><small className="muted">erst, wenn ich die Überweisung bestätige</small></span></label>
            <label className={`treatment-option ${restMode === 'carry' ? 'on' : ''}`}><input type="radio" checked={restMode === 'carry'} onChange={() => setRestMode('carry')} />
              <span><b>➡️ In den nächsten Monat mitnehmen</b><small className="muted">10 € übrig → nächsten Monat 10 € mehr; ein Minus wird abgezogen</small></span></label>
          </div>
        )}
        {kind === 'expense' && owner !== null && (
          <fieldset className="plain-fieldset treatment">
            <legend>Wie zählt die Ausgabe?</legend>
            {(['family', 'personal'] as Treatment[]).map((t) => (
              <label key={t} className={`treatment-option ${treatment === t ? 'on' : ''}`}>
                <input type="radio" name="treatment" checked={treatment === t} onChange={() => setTreatment(t)} />
                <span><b>{TREATMENT_LABELS[t].icon} {TREATMENT_LABELS[t].label}</b><small className="muted">{TREATMENT_LABELS[t].hint}</small></span>
              </label>
            ))}
          </fieldset>
        )}
        {kind === 'expense' && owner === user.id && treatment !== 'family' && (
          <label className="checkbox">
            <input type="checkbox" checked={priv} onChange={(e) => setPriv(e.target.checked)} /> Nur ich sehe diese Ausgabe (zählt trotzdem in der Berechnung)
          </label>
        )}

        {interval !== 'once' && interval !== 'plan' && (
          <div className="row">
            <label>
              {entry ? 'Änderung gilt ab' : 'Gilt ab'}
              <input type="month" value={from} onChange={(e) => e.target.value && setFrom(e.target.value)} required />
            </label>
            <label>
              Endet nach <small className="muted">(optional)</small>
              <input type="month" value={until} min={from} onChange={(e) => setUntil(e.target.value)} />
            </label>
          </div>
        )}
        {splits && <p className="hint">Bis {monthName(shiftMonth(from, -1))} bleibt der bisherige Eintrag ({euro(Math.abs(entry!.amount))}) – ab {monthName(from)} gilt die Änderung.</p>}

        {error && <p className="error">{error}</p>}
        <div className="form-actions">
          {onDelete && entry && !ending && (
            entry.interval === 'once' || entry.interval === 'plan' || !entry.valid_from || entry.valid_from >= shownMonth
              ? <button type="button" className="button danger" disabled={busy} onClick={() => confirm('Eintrag löschen?') && void run(async () => { await onDelete(); onClose(); })}>Löschen</button>
              : <button type="button" className="button danger" disabled={busy} onClick={() => setEnding(true)}>Beenden …</button>
          )}
          {ending && (
            <span className="finance-end">
              Letzter Monat: <b>{monthName(shiftMonth(from, -1))}</b>
              <button type="button" className="button danger small" disabled={busy} onClick={endEntry}>Beenden</button>
              <button type="button" className="link-button" onClick={() => onDelete && confirm('Ganz löschen – auch in allen früheren Monaten?') && void run(async () => { await onDelete(); onClose(); })}>ganz löschen</button>
            </span>
          )}
          <span className="spacer" />
          <button type="button" className="button" onClick={onClose}>Abbrechen</button>
          <button className="button primary" disabled={busy || cents === null}>Speichern</button>
        </div>
        {ending && <p className="hint">„Beenden“ heißt: ab {monthName(from)} fällt der Eintrag weg, die Monate davor bleiben, wie sie waren. Den Monat oben bei „Änderung gilt ab“ einstellen.</p>}
      </form>
    </Modal>
  );
}

/** Ganz oben: für jedes Konto – was kommt rein, was wird fest abgebucht, was wird überwiesen, was bleibt frei */
function OverviewCard({ state, month, onMonth }: { state: FinanceState; month: string; onMonth(m: string): void }) {
  const { member } = useFamily();
  const { summary } = state;
  const transfersIn = summary.people.reduce((a, p) => a + Math.max(0, p.transfer), 0);
  const paidBack = summary.people.reduce((a, p) => a + Math.max(0, -p.transfer), 0);
  const sharedIn = transfersIn + summary.shared_income;
  const sharedOut = summary.shared_expenses + paidBack;
  // Extrakonten bekommen Geld vom gemeinsamen Konto – der Betrag wird am Monatsende eingetragen (abgehakt)
  const savedDone = state.savings.filter((x) => x.done !== null);
  const saved = savedDone.reduce((a, x) => a + (x.done ?? 0), 0);
  const cols = [
    {
      key: 'shared', icon: <span className="finance-icon" aria-hidden>🏦</span>, name: 'Gemeinsames Konto',
      rows: [
        ['Kommt aufs Konto', sharedIn, `${euro(transfersIn)} Überweisungen${summary.shared_income ? ` + ${euro(summary.shared_income)} Einnahmen` : ''}`],
        ['Wird fest abgebucht', -sharedOut, paidBack ? `inkl. ${euro(paidBack)} Rückzahlung` : 'Miete, Verträge, Budgets …'],
        ['Überweisung', null, ''],
      ] as [string, number | null, string][],
      free: sharedIn - sharedOut, freeLabel: 'Bleibt als Puffer',
      after: state.savings.length ? (
        <div className="overview-after">
          <span>🐷 Aufs Extrakonto<small className="muted">{saved ? savedDone.map((x) => x.name).join(' + ') : 'vom Rest – trägst du am Monatsende ein'}</small></span>
          <b>{saved ? euro(saved) : '–'}</b>
        </div>
      ) : null,
    },
    ...summary.people.map((p) => ({
      key: String(p.user_id), icon: member(p.user_id) ? <Avatar member={member(p.user_id)!} size={26} /> : null, name: member(p.user_id)?.name.split(' ')[0] ?? '',
      rows: [
        ['Kommt aufs Konto', p.income, 'Einkommen'],
        ['Wird fest abgebucht', -(p.family_paid + p.expenses), [p.family_paid && `🤝 ${euro(p.family_paid)}`, p.expenses && `👤 ${euro(p.expenses)}`].filter(Boolean).join(' · ') || '–'],
        ['Überweisung', p.transfer > 0 ? -p.transfer : p.transfer < 0 ? -p.transfer : 0, p.transfer >= 0 ? 'aufs gemeinsame Konto' : 'bekommt vom gemeinsamen Konto'],
      ] as [string, number | null, string][],
      free: p.left, freeLabel: 'Bleibt frei', after: null,
    })),
  ];
  return (
    <section className="card overview-card">
      <header className="section-header">
        <h2>Übersicht</h2>
        <span className="spacer" />
        <div className="month-switch">
          <button type="button" className="icon-button" aria-label="Voriger Monat" onClick={() => onMonth(shiftMonth(month, -1))}><Icon name="left" size={18} /></button>
          <strong>{monthName(month)}</strong>
          <button type="button" className="icon-button" aria-label="Nächster Monat" onClick={() => onMonth(shiftMonth(month, 1))}><Icon name="right" size={18} /></button>
          {month !== thisMonth() && <button type="button" className="link-button" onClick={() => onMonth(thisMonth())}>Heute</button>}
        </div>
      </header>
      <div className="overview-cols">
        {cols.map((c) => (
          <div key={c.key} className={`overview-col ${c.key === 'shared' ? 'shared' : ''}`}>
            <h3>{c.icon} {c.name}</h3>
            {c.rows.map(([label, value, hint]) => (
              <div key={label} className="overview-row">
                <span>{label}<small className="muted">{hint}</small></span>
                <b className={value !== null && value < 0 ? 'out' : 'in'}>{value === null ? '–' : `${value < 0 ? '− ' : value > 0 ? '+ ' : ''}${euro(Math.abs(value))}`}</b>
              </div>
            ))}
            <div className="overview-free">
              <span>{c.freeLabel}</span>
              <strong className={c.free < 0 ? 'negative' : ''}>{euro(c.free)}</strong>
            </div>
            {c.after}
          </div>
        ))}
      </div>
      <small className="hint">🤝 Teilen wir uns (vom eigenen Konto bezahlt) · 👤 Zahle ich allein (aus dem freien Geld). Budgets zählen mit dem geplanten Betrag.</small>
    </section>
  );
}

/** Gemeinsames Konto: die echten Einkäufe unter dem Haushaltsgeld-Eintrag */
function BudgetPurchases({ entry, state }: { entry: FinanceEntry; state: FinanceState }) {
  const { member } = useFamily();
  const list = state.spending.filter((x) => x.entry_id === entry.id);
  const spent = list.reduce((a, x) => a + x.amount, 0);
  const rest = entry.amount - spent;
  return (
    <details className="budget-purchases">
      <summary>
        {list.length ? `${list.length} ${list.length === 1 ? 'Einkauf' : 'Einkäufe'}` : 'Noch keine Einkäufe'}: <b>{euro(spent)}</b> ausgegeben ·{' '}
        <b className={rest < 0 ? 'negative' : ''}>{rest >= 0 ? `${euro(rest)} übrig` : `${euro(-rest)} drüber`}</b>
      </summary>
      {list.length > 0 && (
        <ul>
          {list.map((x) => (
            <li key={x.id}>
              <span>{new Date(x.date).toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit' })}</span>
              <span className="spacer">{x.note || '–'}{x.created_by && <small className="muted"> · {member(x.created_by)?.name.split(' ')[0]}</small>}</span>
              <b>{euro(x.amount)}</b>
            </li>
          ))}
        </ul>
      )}
    </details>
  );
}

const fmtDate = (d: string) => new Date(d).toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit' });
/** „Rate 2 von 3 am 17.01. · danach noch 23,00 €“ */
function planText(e: FinanceEntry, month: string) {
  const list = e.schedule ?? [];
  const idx = list.findIndex((p) => p.date.startsWith(month));
  const after = list.filter((p) => p.date.slice(0, 7) > month).reduce((a, p) => a + p.amount, 0);
  const these = list.filter((p) => p.date.startsWith(month)).map((p) => fmtDate(p.date)).join(', ');
  return `Rate ${idx + 1} von ${list.length} am ${these}${after ? ` · danach noch ${euro(after)}` : ' · letzte Rate'}`;
}
function planDates(e: FinanceEntry, month: string) {
  return (e.schedule ?? []).filter((p) => p.date.startsWith(month)).map((p) => fmtDate(p.date)).join(', ');
}

/** Raten eingeben: Datum + Betrag je Zeile, oder einen Gesamtbetrag gleichmäßig aufteilen */
function RatesEditor({ rates, onChange }: { rates: { date: string; amount: string }[]; onChange(r: { date: string; amount: string }[]): void }) {
  const [total, setTotal] = useState('');
  const [count, setCount] = useState('3');
  const [first, setFirst] = useState(rates[0]?.date ?? new Date().toISOString().slice(0, 10));
  const set = (i: number, patch: Partial<{ date: string; amount: string }>) => onChange(rates.map((x, j) => (j === i ? { ...x, ...patch } : x)));
  const next = (date: string) => {
    const d = new Date(date);
    const n = new Date(d.getFullYear(), d.getMonth() + 1, Math.min(d.getDate(), 28));
    // Tag behalten, wenn es ihn im nächsten Monat gibt
    const keep = new Date(d.getFullYear(), d.getMonth() + 1, d.getDate());
    const use = keep.getMonth() === (d.getMonth() + 1) % 12 ? keep : n;
    return `${use.getFullYear()}-${String(use.getMonth() + 1).padStart(2, '0')}-${String(use.getDate()).padStart(2, '0')}`;
  };
  const split = () => {
    const cents = parseEuro(total);
    const n = Math.max(1, Math.min(60, Number(count) || 1));
    if (!cents || !first) return;
    const part = Math.floor(cents / n);
    const out: { date: string; amount: string }[] = [];
    let date = first;
    for (let i = 0; i < n; i++) {
      const value = i === n - 1 ? cents - part * (n - 1) : part;
      out.push({ date, amount: (value / 100).toFixed(2).replace('.', ',') });
      date = next(date);
    }
    onChange(out);
  };
  const sum = rates.reduce((a, x) => a + (parseEuro(x.amount) ?? 0), 0);
  return (
    <fieldset className="plain-fieldset rates">
      <legend>Raten</legend>
      <table className="plain-table rates-table">
        <thead><tr><th>#</th><th>Datum</th><th>Betrag in €</th><th /></tr></thead>
        <tbody>
          {rates.map((x, i) => (
            <tr key={i}>
              <td>{i + 1}</td>
              <td><input type="date" value={x.date} onChange={(e) => set(i, { date: e.target.value })} required aria-label={`Datum Rate ${i + 1}`} /></td>
              <td><input value={x.amount} onChange={(e) => set(i, { amount: e.target.value })} inputMode="decimal" placeholder="0,00" required aria-label={`Betrag Rate ${i + 1}`} /></td>
              <td>{rates.length > 1 && <button type="button" className="icon-button" aria-label={`Rate ${i + 1} entfernen`} onClick={() => onChange(rates.filter((_, j) => j !== i))}><Icon name="trash" size={16} /></button>}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <div className="row align-center">
        <button type="button" className="link-button" onClick={() => onChange([...rates, { date: next(rates.at(-1)?.date || first), amount: rates.at(-1)?.amount ?? '' }])}>
          <Icon name="plus" size={14} /> Rate hinzufügen
        </button>
        <span className="spacer" />
        <span>Zusammen <b>{euro(sum)}</b> in {rates.length} {rates.length === 1 ? 'Rate' : 'Raten'}</span>
      </div>
      <details className="rates-split">
        <summary>Gesamtbetrag gleichmäßig aufteilen</summary>
        <div className="row align-end">
          <label>Gesamt €<input value={total} onChange={(e) => setTotal(e.target.value)} inputMode="decimal" placeholder="115,00" /></label>
          <label>Raten<input type="number" min={1} max={60} value={count} onChange={(e) => setCount(e.target.value)} /></label>
          <label>Erste Rate am<input type="date" value={first} onChange={(e) => setFirst(e.target.value)} /></label>
          <button type="button" className="button small" onClick={split}>Aufteilen</button>
        </div>
        <small className="hint">Monatlich am selben Tag; ein Rest-Cent kommt in die letzte Rate. Danach lässt sich jede Rate einzeln ändern.</small>
      </details>
    </fieldset>
  );
}

/** „Februar, Mai, August und November“ */
function dueMonthsText(interval: FinanceInterval, first: number) {
  const step = interval === 'quarterly' ? 3 : 6;
  const months = Array.from({ length: 12 / step }, (_, i) => MONTH_NAMES[(first - 1 + i * step) % 12]);
  return months.length > 1 ? `${months.slice(0, -1).join(', ')} und ${months.at(-1)}` : months[0];
}

/** Haushaltsgeld: Budget, echte Einkäufe, Rest aufs Sparkonto */
function BudgetCard({ state, month, onAdd, onUpdate, onRemove, onCheck, onEdit }: {
  state: FinanceState;
  month: string;
  onAdd(d: { entry_id: number; date: string; amount: number; note: string; parts?: { entry_id: number | null; amount: number }[] }): Promise<unknown>;
  onUpdate(id: number, d: { entry_id: number; date: string; amount: number; note: string; parts?: { entry_id: number | null; amount: number }[] }): Promise<unknown>;
  onRemove(id: number): Promise<unknown>;
  onCheck(key: string, done: boolean, amount?: number): Promise<unknown>;
  onEdit(d: Draft): void;
}) {
  const { member } = useFamily();
  const budgets = state.entries.filter((e) => e.budget && activeIn(e, month));
  const [open, setOpen] = useState<number | null>(null);
  const [amount, setAmount] = useState('');
  const [note, setNote] = useState('');
  const [parts, setParts] = useState<PurchasePart[]>([]);
  const [editing, setEditing] = useState<FinanceSpending | null>(null);
  const today = new Date().toISOString().slice(0, 10);
  const [date, setDate] = useState(today.startsWith(month) ? today : `${month}-01`);
  useEffect(() => setDate(today.startsWith(month) ? today : `${month}-01`), [month, today]);
  const { busy, error, run } = useAsync();
  const running = month >= thisMonth();
  // verfügbar = Budget + Übertrag aus dem Vormonat (nur bei „mitnehmen“)
  const carryOf = (b: FinanceEntry) => state.budget_carry[b.id] ?? 0;
  const available = budgets.map((b) => b.amount + carryOf(b));
  const rests = budgets.map((b, i) => available[i] - state.spending.filter((x) => x.entry_id === b.id).reduce((a, x) => a + x.amount, 0));
  // aufs Sparkonto nur die Budgets mit „Sparkonto“
  const savings = rests.reduce((a, v, i) => a + (budgets[i].rest_mode === 'carry' ? 0 : Math.max(0, v)), 0);
  const anySavings = budgets.some((b) => b.rest_mode !== 'carry');
  const saved = state.checks.find((c) => c.key === 'savings');

  if (!budgets.length) {
    return (
      <section className="card budget-card">
        <h2>🛒 Budgets</h2>
        <p className="muted">Feste Budgets, z. B. 600 € im Monat für Lebensmittel, 80 € Drogerie oder 100 € Freizeit: Ausgaben eintragen. Was am Monatsende übrig ist, geht nach deiner Bestätigung aufs Sparkonto oder wird in den nächsten Monat mitgenommen – pro Budget wählbar.</p>
        <button type="button" className="button" onClick={() => onEdit({ owner_id: null, kind: 'expense', budget: true })}><Icon name="plus" size={16} /> Budget anlegen</button>
      </section>
    );
  }
  return (
    <section className="card budget-card">
      <header className="section-header">
        <h2>🛒 Budgets · {SHORT_MONTH(month)}</h2>
        <span className="spacer" />
        <button type="button" className="button small" onClick={() => onEdit({ owner_id: null, kind: 'expense', budget: true })}><Icon name="plus" size={14} /> Budget</button>
      </header>
      {budgets.map((b, i) => {
        const spent = available[i] - rests[i];
        const list = state.spending.filter((x) => x.entry_id === b.id);
        const pct = Math.min(100, Math.round((spent / Math.max(1, available[i])) * 100));
        const carry = carryOf(b);
        return (
          <div key={b.id} className="budget">
            <div className="budget-head">
              <button type="button" className="link-button" onClick={() => onEdit({ entry: b, owner_id: null, kind: 'expense' })}><strong>{b.title}</strong></button>
              <span className={rests[i] < 0 ? 'negative' : ''}>{euro(spent)} von {euro(available[i])}</span>
            </div>
            {carry !== 0 && (
              <small className="muted budget-carry">{euro(b.amount)} {carry > 0 ? '+' : '−'} {euro(Math.abs(carry))} {carry > 0 ? 'übrig' : 'überzogen'} aus {SHORT_MONTH(shiftMonth(month, -1))}</small>
            )}
            <div className={`budget-bar ${rests[i] < 0 ? 'over' : pct > 85 ? 'tight' : ''}`}><span style={{ width: `${pct}%` }} /></div>
            <p className="budget-rest">
              {rests[i] >= 0 ? <>Noch <b>{euro(rests[i])}</b> übrig</> : <><b className="negative">{euro(-rests[i])} drüber</b></>}
              <small className="muted"> · Rest {b.rest_mode === 'carry' ? '➡️ in den nächsten Monat' : '🐷 aufs Sparkonto'}</small>
            </p>
            {open === b.id ? (
              <form className="budget-add" onSubmit={(e) => {
                e.preventDefault();
                const cents = parseEuro(amount);
                if (!cents) return;
                const split = partsForServer(parts);
                if (!split) return;
                void run(async () => {
                  await onAdd({ entry_id: b.id, date, amount: cents, note, parts: split });
                  setAmount('');
                  setNote('');
                  setParts([]);
                });
              }}>
                <input value={amount} onChange={(e) => setAmount(e.target.value)} inputMode="decimal" placeholder="Betrag €" required aria-label="Betrag" autoFocus />
                <input value={note} onChange={(e) => setNote(e.target.value)} placeholder="z. B. Rewe" maxLength={100} aria-label="Notiz" />
                <input type="date" value={date} onChange={(e) => setDate(e.target.value)} aria-label="Datum" />
                <PurchaseParts parts={parts} onChange={setParts} total={parseEuro(amount)} budget={b} budgets={budgets} />
                <button className="button primary small" disabled={busy}>Eintragen</button>
                <button type="button" className="link-button" onClick={() => { setOpen(null); setParts([]); }}>fertig</button>
              </form>
            ) : (
              <button type="button" className="button small" onClick={() => setOpen(b.id)}><Icon name="plus" size={14} /> Einkauf eintragen</button>
            )}
            {list.length > 0 && (
              <details className="budget-list">
                <summary>{list.length} {list.length === 1 ? 'Einkauf' : 'Einkäufe'}</summary>
                <ul>
                  {list.map((x) => (
                    <li key={x.id}>
                      <span>{new Date(x.date).toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit' })}</span>
                      <span className="spacer">{x.note || '–'}{x.created_by && <small className="muted"> · {member(x.created_by)?.name.split(' ')[0]}</small>}</span>
                      <b>{euro(x.amount)}</b>
                      <button type="button" className="icon-button" aria-label="Einkauf bearbeiten" onClick={() => setEditing(x)}><Icon name="edit" size={14} /></button>
                    </li>
                  ))}
                </ul>
              </details>
            )}
          </div>
        );
      })}
      {editing && (
        <SpendingDialog spending={editing} budgets={state.entries.filter((e) => e.budget && (activeIn(e, month) || e.id === editing.entry_id))}
          onClose={() => setEditing(null)} onSave={(d) => onUpdate(editing.id, d)} onRemove={() => onRemove(editing.id)} />
      )}
      {anySavings && (
      <div className={`budget-savings ${saved ? 'done' : ''}`}>
        <span>🐷 {running && month === thisMonth() ? 'Stand jetzt fürs Sparkonto' : 'Aufs Sparkonto'}: <b>{euro(saved ? saved.amount : savings)}</b></span>
        {saved ? (
          <span className="budget-confirmed">✓ bestätigt <button type="button" className="link-button" onClick={() => void run(() => onCheck('savings', false))}>zurücknehmen</button></span>
        ) : (
          <button type="button" className="button small" disabled={savings === 0}
            onClick={() => confirm(`${euro(savings)} vom Haushaltsgeld-Rest (${SHORT_MONTH(month)}) aufs Sparkonto überwiesen?`) && void run(() => onCheck('savings', true, savings))}>
            Überweisung bestätigen
          </button>
        )}
      </div>
      )}
      {saved && saved.amount !== savings && <p className="hint">Überwiesen wurden {euro(saved.amount)} – inzwischen sind es {euro(savings)}.</p>}
      {error && <p className="error">{error}</p>}
    </section>
  );
}

/** Wann wird was abgebucht: dieser Monat und die nächsten 12 Monate (vierteljährlich, halbjährlich, jährlich, einmalig) */
function DueCard({ state, month }: { state: FinanceState; month: string }) {
  const { member } = useFamily();
  const big = state.entries.filter((e) => e.kind === 'expense' && e.interval !== 'monthly');
  if (!big.length) return null;
  const months = Array.from({ length: 12 }, (_, i) => shiftMonth(month, i));
  const rows = months.map((m) => ({ month: m, items: big.filter((e) => dueIn(e, m)) })).filter((r) => r.items.length);
  const missing = big.filter((e) => e.interval !== 'once' && e.interval !== 'plan' && !e.due_month);
  const whose = (e: FinanceEntry) => (e.owner_id === null ? '🏦' : member(e.owner_id)?.name.split(' ')[0]);
  return (
    <section className="card due-card">
      <h2>📆 Größere Abbuchungen</h2>
      {rows.length === 0 && <p className="muted">In den nächsten 12 Monaten nichts.</p>}
      <ul className="due-list">
        {rows.map((r) => (
          <li key={r.month} className={r.month === month ? 'now' : ''}>
            <span className="due-month">{r.month === month ? `Jetzt im ${SHORT_MONTH(r.month)}` : monthName(r.month)}</span>
            <span className="due-items">
              {r.items.map((e) => (
                <span key={e.id}>
                  {e.title}{e.interval === 'plan' && <small className="muted"> Rate {planDates(e, r.month)}</small>} <small className="muted">{whose(e)}</small>{' '}
                  <b>{euro(e.interval === 'plan' ? perMonth(e, r.month) : e.amount)}</b>
                </span>
              ))}
            </span>
          </li>
        ))}
      </ul>
      {missing.length > 0 && <p className="hint">Ohne Abbuchungsmonat: {missing.map((e) => e.title).join(', ')} – beim Eintrag „Abgebucht im“ wählen.</p>}
    </section>
  );
}

type SavingsData = Partial<Pick<FinanceSavings, 'name' | 'mode' | 'amount' | 'start_balance'>>;
const cents = (c: number) => (c / 100).toFixed(2).replace('.', ',');

/** Eigene Extrakonten fürs Ersparte: jeden Monat einen festen Betrag oder was übrig bleibt überweisen und abhaken */
function SavingsCard({ state, month, onCheck, onAdd, onSave, onRemove }: {
  state: FinanceState;
  month: string;
  onCheck(key: string, done: boolean, amount?: number): Promise<unknown>;
  onAdd(data: SavingsData): Promise<unknown>;
  onSave(id: number, data: SavingsData): Promise<unknown>;
  onRemove(id: number): Promise<unknown>;
}) {
  const { run, error } = useAsync();
  const [editing, setEditing] = useState<FinanceSavings | 'new' | null>(null);
  const [amounts, setAmounts] = useState<Record<number, string>>({});
  useEffect(() => setAmounts({}), [month]);
  const total = state.savings.reduce((a, x) => a + x.balance, 0);
  return (
    <section className="card savings-card">
      <header className="section-header">
        <h2>🐷 Meine Extrakonten</h2>
        <span className="spacer" />
        {state.savings.length > 1 && <small className="muted">zusammen <b>{euro(total)}</b></small>}
      </header>
      {state.savings.length === 0 ? (
        <>
          <p className="muted">Konten fürs Ersparte: Am Monatsende kommt der Rest vom gemeinsamen Konto drauf – den Betrag trägst du dann ein. Nur du siehst sie.</p>
          <button type="button" className="button" onClick={() => void run(async () => {
            await onAdd({ name: 'Extrakonto 1', mode: 'rest' });
            await onAdd({ name: 'Extrakonto 2', mode: 'fixed', amount: 0 });
          })}>Extrakonto 1 und 2 anlegen</button>
        </>
      ) : (
        <ul className="transfer-list">
          {state.savings.map((x) => {
            const text = x.done !== null ? cents(x.done) : amounts[x.id] ?? (x.planned ? cents(x.planned) : '');
            const value = parseEuro(text);
            return (
              <li key={x.id} className={x.done !== null ? 'done' : ''}>
                <div className="transfer-main">
                  <strong>{x.name} <span className="savings-balance">{euro(x.balance)}</span></strong>
                  <small className="muted">
                    {x.mode === 'fixed' ? `fest ${euro(x.amount)} im Monat vom gemeinsamen Konto` : 'vom gemeinsamen Konto · Betrag am Monatsende eintragen'}
                    {' · '}<button type="button" className="link-button" onClick={() => setEditing(x)}>ändern</button>
                  </small>
                </div>
                <span className="transfer-side">
                  <label className="savings-amount">
                    <span className="muted">{SHORT_MONTH(month)}:</span>
                    <input inputMode="decimal" value={text} disabled={x.done !== null} aria-label={`Betrag auf ${x.name}`} placeholder="0,00"
                      onChange={(e) => setAmounts({ ...amounts, [x.id]: e.target.value })} /> €
                  </label>
                  <label className="checkbox transfer-check">
                    <input type="checkbox" checked={x.done !== null} disabled={x.done === null && (value === null || value <= 0)}
                      onChange={(e) => void run(() => onCheck(`saving:${x.id}`, e.target.checked, value ?? 0))} /> überwiesen
                  </label>
                </span>
              </li>
            );
          })}
        </ul>
      )}
      {state.savings.length > 0 && (
        <div className="row">
          <small className="hint">Am Monatsende eintragen, was vom gemeinsamen Konto aufs Extrakonto geht, und abhaken. Der Kontostand zählt alles Abgehakte zusammen. Nur du siehst diese Konten.</small>
          <span className="spacer" />
          <button type="button" className="button small" onClick={() => setEditing('new')}>+ Konto</button>
        </div>
      )}
      {error && <p className="error">{error}</p>}
      {editing && (
        <SavingsDialog
          saving={editing === 'new' ? undefined : editing}
          defaultName={`Extrakonto ${state.savings.length + 1}`}
          onClose={() => setEditing(null)}
          onSave={(d) => (editing === 'new' ? onAdd(d) : onSave(editing.id, d))}
          onRemove={editing === 'new' ? undefined : () => onRemove(editing.id)}
        />
      )}
    </section>
  );
}

function SavingsDialog({ saving, defaultName, onClose, onSave, onRemove }: {
  saving?: FinanceSavings;
  defaultName: string;
  onClose(): void;
  onSave(data: SavingsData): Promise<unknown>;
  onRemove?(): Promise<unknown>;
}) {
  const [name, setName] = useState(saving?.name ?? defaultName);
  const [mode, setMode] = useState(saving?.mode ?? 'fixed');
  const [amount, setAmount] = useState(saving?.amount ? cents(saving.amount) : '');
  const [start, setStart] = useState(cents(saving?.start_balance ?? 0));
  const { busy, error, run, setError } = useAsync();
  return (
    <Modal title={saving ? saving.name : 'Neues Extrakonto'} onClose={onClose}>
      <form className="form" onSubmit={(e: FormEvent) => {
        e.preventDefault();
        const a = mode === 'fixed' ? parseEuro(amount || '0') : saving?.amount ?? 0;
        const st = parseEuro(start || '0');
        if (a === null || a < 0) return setError('Bitte einen gültigen Betrag eingeben');
        if (st === null) return setError('Bitte einen gültigen Kontostand eingeben');
        void run(async () => {
          await onSave({ name, mode, amount: a, start_balance: st });
          onClose();
        });
      }}>
        <label>Name<input value={name} onChange={(e) => setName(e.target.value)} maxLength={50} required /></label>
        <div className="field">
          <span>Jeden Monat überweisen</span>
          <label className={`treatment-option ${mode === 'rest' ? 'on' : ''}`}><input type="radio" checked={mode === 'rest'} onChange={() => setMode('rest')} /><span>Betrag trage ich am Monatsende ein</span></label>
          <label className={`treatment-option ${mode === 'fixed' ? 'on' : ''}`}><input type="radio" checked={mode === 'fixed'} onChange={() => setMode('fixed')} /><span>fester Betrag</span></label>
        </div>
        {mode === 'fixed' && (
          <label>Betrag im Monat (€)<input inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="z. B. 200" /></label>
        )}
        <p className="hint">Das Geld kommt vom gemeinsamen Konto, nicht von deinem eigenen.</p>
        <label>Startstand (€) <span className="hint">(was vor dem ersten Abhaken schon drauf ist)</span>
          <input inputMode="decimal" value={start} onChange={(e) => setStart(e.target.value)} />
        </label>
        {error && <p className="error">{error}</p>}
        <div className="form-actions">
          {onRemove && (
            <button type="button" className="button danger" disabled={busy}
              onClick={() => confirm(`„${saving?.name}“ löschen? Die abgehakten Beträge verschwinden mit.`) && void run(async () => { await onRemove(); onClose(); })}>Löschen</button>
          )}
          <span className="spacer" />
          <button type="button" className="button" onClick={onClose}>Abbrechen</button>
          <button className="button primary" disabled={busy}>Speichern</button>
        </div>
      </form>
    </Modal>
  );
}

/** Einkauf nachträglich ändern: Betrag, Notiz, Datum, Budget – oder Positionen abziehen */
function SpendingDialog({ spending, budgets, onClose, onSave, onRemove }: {
  spending: FinanceSpending;
  budgets: FinanceEntry[];
  onClose(): void;
  onSave(d: { entry_id: number; date: string; amount: number; note: string; parts?: { entry_id: number | null; amount: number }[] }): Promise<unknown>;
  onRemove(): Promise<unknown>;
}) {
  const [amount, setAmount] = useState(cents(spending.amount));
  const [note, setNote] = useState(spending.note.replace(/ \(aus [\d.,]+ €\)$/, ''));
  const [date, setDate] = useState(spending.date);
  const [entryId, setEntryId] = useState(spending.entry_id);
  const [parts, setParts] = useState<PurchasePart[]>([]);
  const { busy, error, run, setError } = useAsync();
  const budget = budgets.find((b) => b.id === entryId) ?? budgets[0];
  return (
    <Modal title="Einkauf bearbeiten" onClose={onClose}>
      <form className="form" onSubmit={(e: FormEvent) => {
        e.preventDefault();
        const total = parseEuro(amount);
        if (!total) return setError('Bitte einen gültigen Betrag eingeben');
        const split = partsForServer(parts);
        if (!split) return setError('Bitte bei den Positionen gültige Beträge eingeben');
        if (split.reduce((a, p) => a + p.amount, 0) > total) return setError('Die Positionen sind zusammen mehr als der Einkauf');
        void run(async () => {
          await onSave({ entry_id: entryId, date, amount: total, note, parts: split });
          onClose();
        });
      }}>
        <label>Betrag (€)<input inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} required /></label>
        <label>Notiz<input value={note} onChange={(e) => setNote(e.target.value)} maxLength={100} placeholder="z. B. Lidl" /></label>
        <label>Datum<input type="date" value={date} onChange={(e) => setDate(e.target.value)} required /></label>
        <label>Budget
          <select value={entryId} onChange={(e) => setEntryId(Number(e.target.value))}>
            {budgets.map((b) => <option key={b.id} value={b.id}>{b.title}</option>)}
          </select>
        </label>
        {budget && (
          <div className="purchase-edit">
            <span>Aufteilen</span>
            <PurchaseParts parts={parts} onChange={setParts} total={parseEuro(amount)} budget={budget} budgets={budgets} />
          </div>
        )}
        {error && <p className="error">{error}</p>}
        <div className="form-actions">
          <button type="button" className="button danger" disabled={busy}
            onClick={() => confirm('Einkauf löschen?') && void run(async () => { await onRemove(); onClose(); })}>Löschen</button>
          <span className="spacer" />
          <button type="button" className="button" onClick={onClose}>Abbrechen</button>
          <button className="button primary" disabled={busy}>Speichern</button>
        </div>
      </form>
    </Modal>
  );
}
