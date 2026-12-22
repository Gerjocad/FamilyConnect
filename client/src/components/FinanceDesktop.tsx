import { useEffect, useState } from 'react';
import { api } from '../api';
import { euro, monthName, perMonth, shiftMonth, type FinanceState } from '../finance';
import { onLiveChange } from '../live';
import { useFamily } from '../session';
import { Icon } from './Icon';

interface YearMonth {
  month: string;
  shared_expenses: number;
  shared_income: number;
  needed: number;
  transfers: Record<string, number>;
  left: Record<string, number>;
  budget: number;
  spent: number;
  checks: { key: string; amount: number }[];
}
interface Year { people: { id: number; name: string }[]; months: YearMonth[] }

const short = (m: string) => new Date(Number(m.slice(0, 4)), Number(m.slice(5)) - 1, 1).toLocaleDateString('de-DE', { month: 'short' });
const plain = (cents: number) => (cents / 100).toFixed(2).replace('.', ',');

/** Breiter Bildschirm (PC/Tablet quer)? */
export function useWide(min = 1000) {
  const [wide, setWide] = useState(() => matchMedia(`(min-width: ${min}px)`).matches);
  useEffect(() => {
    const q = matchMedia(`(min-width: ${min}px)`);
    const update = () => setWide(q.matches);
    q.addEventListener('change', update);
    return () => q.removeEventListener('change', update);
  }, [min]);
  return wide;
}

function download(name: string, rows: (string | number)[][]) {
  // Semikolon und BOM, damit Excel (deutsch) Umlaute und Spalten richtig liest
  const text = '﻿' + rows.map((r) => r.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(';')).join('\r\n');
  const url = URL.createObjectURL(new Blob([text], { type: 'text/csv;charset=utf-8' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

const WINDOW = 4;

/** Die nächsten Monate (4 auf einmal, mit Pfeilen weiterblättern) mit Export – nur am PC */
export function YearOverview({ month, onPick, state }: { month: string; onPick(m: string): void; state: FinanceState }) {
  const { family } = useFamily();
  const [start, setStart] = useState(month);
  const [data, setData] = useState<Year | null>(null);
  // springt nur mit, wenn der oben gewählte Monat nicht zu sehen ist
  useEffect(() => setStart((s) => (month < s || month > shiftMonth(s, WINDOW - 1) ? month : s)), [month]);
  useEffect(() => {
    const load = () => void api<Year>(`/families/${family.id}/finance/year?from=${start}&count=${WINDOW}`).then(setData, () => undefined);
    load();
    return onLiveChange((r) => r === 'finance' && load());
  }, [family.id, start]);
  if (!data) return null;
  const year = start.slice(0, 4);
  const first = (n: string) => n.split(' ')[0];
  const done = (m: YearMonth, key: string) => m.checks.some((c) => c.key === key);
  const hasBudget = data.months.some((m) => m.budget > 0);

  // Export: immer das ganze Jahr, in dem die Ansicht beginnt
  const exportCsv = async () => {
    const full = await api<Year>(`/families/${family.id}/finance/year?from=${year}-01`);
    const rows: (string | number)[][] = [
      ['Monat', 'Gemeinsame Ausgaben', 'Gemeinsame Einnahmen', 'Aufs gemeinsame Konto', ...full.people.flatMap((p) => [`Überweisung ${p.name}`, `überwiesen ${first(p.name)}`, `Bleibt ${p.name}`]),
        'Budgets geplant', 'Budgets ausgegeben', 'Aufs Sparkonto', 'Sparkonto überwiesen'],
      ...full.months.map((m) => [
        monthName(m.month), plain(m.shared_expenses), plain(m.shared_income), plain(m.needed),
        ...full.people.flatMap((p) => [plain(m.transfers[p.id] ?? 0), done(m, `transfer:${p.id}`) ? 'ja' : '', plain(m.left[p.id] ?? 0)]),
        plain(m.budget), plain(m.spent), plain(Math.max(0, m.budget - m.spent)), done(m, 'savings') ? 'ja' : '',
      ]),
      [],
      ['Einträge'],
      ['Konto', 'Art', 'Bezeichnung', 'Betrag', 'Wie oft', 'Abbuchung im Monat', 'Gilt ab', 'Endet nach', 'Pro Monat (aktuell)'],
      ...state.entries.map((e) => [
        e.owner_id === null ? 'Gemeinsam' : state.people.find((p) => p.id === e.owner_id)?.name ?? '',
        { income: 'Einnahme', expense: e.budget ? 'Haushaltsgeld' : 'Ausgabe', adjustment: 'Manuell' }[e.kind],
        e.title, plain(e.amount), e.interval === 'once' ? `einmalig ${e.month}` : e.interval, e.due_month ?? '', e.valid_from ?? '', e.valid_until ?? '', plain(perMonth(e, month)),
      ]),
    ];
    download(`Finanzen-${year}.csv`, rows);
  };

  const sum = (f: (m: YearMonth) => number) => data.months.reduce((a, m) => a + f(m), 0);
  const row = (label: string, value: (m: YearMonth) => React.ReactNode, total: string) => (
    <tr>
      <th scope="row">{label}</th>
      {data.months.map((m) => <td key={m.month} className={m.month === month ? 'now' : ''}>{value(m)}</td>)}
      <td>{total}</td>
    </tr>
  );

  return (
    <section className="card year-card">
      <header className="section-header">
        <h2>📊 Die nächsten Monate</h2>
        <button type="button" className="icon-button" aria-label="Einen Monat zurück" onClick={() => setStart(shiftMonth(start, -1))}><Icon name="left" size={18} /></button>
        <strong>{short(start)} – {monthName(shiftMonth(start, WINDOW - 1)).replace(/^\S+/, short(shiftMonth(start, WINDOW - 1)))}</strong>
        <button type="button" className="icon-button" aria-label="Einen Monat weiter" onClick={() => setStart(shiftMonth(start, 1))}><Icon name="right" size={18} /></button>
        <span className="spacer" />
        <button type="button" className="button small" onClick={() => void exportCsv()} title={`Ganzes Jahr ${year}`}><Icon name="download" size={16} /> Jahr {year} als Tabelle</button>
      </header>
      <div className="year-scroll">
        <table className="year-table">
          <thead>
            <tr>
              <th />
              {data.months.map((m) => (
                <th key={m.month} className={m.month === month ? 'now' : ''}>
                  <button type="button" className="link-button" onClick={() => onPick(m.month)}>{short(m.month)}</button>
                </th>
              ))}
              <th>Summe</th>
            </tr>
          </thead>
          <tbody>
            {row('Gemeinsame Ausgaben', (m) => euro(m.shared_expenses), euro(sum((m) => m.shared_expenses)))}
            {row('Einnahmen (Kindergeld …)', (m) => (m.shared_income ? `− ${euro(m.shared_income)}` : '–'), `− ${euro(sum((m) => m.shared_income))}`)}
            <tr className="strong">
              <th scope="row">Aufs gemeinsame Konto</th>
              {data.months.map((m) => <td key={m.month} className={m.month === month ? 'now' : ''}>{euro(m.needed)}</td>)}
              <td>{euro(sum((m) => m.needed))}</td>
            </tr>
            {data.people.map((p) => (
              <tr key={p.id}>
                <th scope="row">↳ {first(p.name)} überweist</th>
                {data.months.map((m) => (
                  <td key={m.month} className={m.month === month ? 'now' : ''}>{euro(m.transfers[p.id] ?? 0)}{done(m, `transfer:${p.id}`) && <span className="ok"> ✓</span>}</td>
                ))}
                <td>{euro(sum((m) => m.transfers[p.id] ?? 0))}</td>
              </tr>
            ))}
            {data.people.map((p) => (
              <tr key={`l${p.id}`} className="muted-row">
                <th scope="row">Bleibt {first(p.name)}</th>
                {data.months.map((m) => <td key={m.month} className={`${m.month === month ? 'now' : ''} ${(m.left[p.id] ?? 0) < 0 ? 'negative' : ''}`}>{euro(m.left[p.id] ?? 0)}</td>)}
                <td>{euro(sum((m) => m.left[p.id] ?? 0))}</td>
              </tr>
            ))}
            {hasBudget && (
              <>
                <tr>
                  <th scope="row">🛒 Budgets ausgegeben</th>
                  {data.months.map((m) => <td key={m.month} className={`${m.month === month ? 'now' : ''} ${m.spent > m.budget ? 'negative' : ''}`}>{m.spent ? euro(m.spent) : '–'}</td>)}
                  <td>{euro(sum((m) => m.spent))}</td>
                </tr>
                <tr>
                  <th scope="row">🐷 Aufs Sparkonto</th>
                  {data.months.map((m) => (
                    <td key={m.month} className={m.month === month ? 'now' : ''}>
                      {m.month <= shiftMonth(month, 0) && m.spent ? euro(Math.max(0, m.budget - m.spent)) : '–'}{done(m, 'savings') && <span className="ok"> ✓</span>}
                    </td>
                  ))}
                  <td>{euro(sum((m) => (m.spent ? Math.max(0, m.budget - m.spent) : 0)))}</td>
                </tr>
              </>
            )}
          </tbody>
        </table>
      </div>
      <small className="hint">Mit den Pfeilen monatsweise blättern. Monat anklicken, um ihn oben anzuzeigen. ✓ = abgehakt. Beim Sparkonto zählen nur Monate mit eingetragenen Einkäufen.</small>
    </section>
  );
}

const COLORS = ['#e8590c', '#1971c2', '#2f9e44', '#9c36b5', '#f08c00', '#0c8599', '#c2255c', '#5c940d', '#495057'];

/** „Wofür geht das gemeinsame Geld drauf?“ – Balken je Ausgabe im Monat */
export function SpendingChart({ state, month }: { state: FinanceState; month: string }) {
  const items = state.entries
    .filter((e) => e.owner_id === null && e.kind === 'expense')
    .map((e) => ({ label: e.category || e.title, value: perMonth(e, month) }))
    .filter((x) => x.value > 0);
  const grouped = [...items.reduce((m, x) => m.set(x.label, (m.get(x.label) ?? 0) + x.value), new Map<string, number>())]
    .sort((a, b) => b[1] - a[1]);
  const total = grouped.reduce((a, [, v]) => a + v, 0);
  if (!total) return null;
  // Kleinkram zusammenfassen
  const top = grouped.slice(0, 8);
  const rest = grouped.slice(8).reduce((a, [, v]) => a + v, 0);
  if (rest) top.push(['Sonstiges', rest]);
  return (
    <section className="card chart-card">
      <h2>🍰 Wofür geht das gemeinsame Geld drauf?</h2>
      <p className="muted">{monthName(month)} · zusammen {euro(total)} (Jährliches anteilig pro Monat)</p>
      <div className="stack-bar" aria-hidden>
        {top.map(([label, v], i) => <span key={label} style={{ width: `${(v / total) * 100}%`, background: COLORS[i % COLORS.length] }} title={label} />)}
      </div>
      <ul className="chart-list">
        {top.map(([label, v], i) => (
          <li key={label}>
            <span className="dot" style={{ background: COLORS[i % COLORS.length] }} />
            <span className="spacer">{label}</span>
            <span className="muted">{Math.round((v / total) * 100)} %</span>
            <b>{euro(v)}</b>
          </li>
        ))}
      </ul>
    </section>
  );
}
