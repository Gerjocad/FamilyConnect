import { useState, type FormEvent } from 'react';
import { activeIn, euro, parseEuro, thisMonth, useFinance } from '../finance';
import { usePermissions } from '../permissions';
import { Icon } from './Icon';
import { NavCard } from './NavCard';
import { PurchaseParts, partsForServer, type PurchasePart } from './PurchaseParts';
import { useAsync } from './useAsync';

/** Übersicht: wie viel Haushaltsgeld ist diesen Monat noch übrig (nur Eltern/Admins, nur wenn ein Budget existiert) */
export function BudgetDashCard() {
  const { isManager } = usePermissions();
  return isManager ? <BudgetDash /> : null;
}

function BudgetDash() {
  const month = thisMonth();
  const finance = useFinance(month);
  const [adding, setAdding] = useState<number | null>(null);
  const [amount, setAmount] = useState('');
  const [note, setNote] = useState('');
  const [parts, setParts] = useState<PurchasePart[]>([]);
  const { busy, error, run } = useAsync();
  const state = finance.state;
  const budgets = state?.entries.filter((e) => e.budget && activeIn(e, month)) ?? [];
  if (!state || !budgets.length) return null;

  // wie weit ist der Monat? (für „im Plan“)
  const now = new Date();
  const days = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
  const daysLeft = days - now.getDate() + 1;

  const submit = (e: FormEvent, entryId: number) => {
    e.preventDefault();
    const cents = parseEuro(amount);
    if (!cents) return;
    const split = partsForServer(parts);
    if (!split) return;
    void run(async () => {
      await finance.addSpending({ entry_id: entryId, date: now.toISOString().slice(0, 10), amount: cents, note, parts: split });
      setAmount('');
      setNote('');
      setParts([]);
      setAdding(null);
    });
  };

  return (
    <NavCard to="/finanzen" className="budget-dash">
      <header className="section-header">
        <h2>🛒 Haushaltsgeld</h2>
        <span className="spacer" />
        <span className="nav-card-chevron" aria-hidden="true"><Icon name="right" size={18} /></span>
      </header>
      {budgets.map((b) => {
        const spent = state.spending.filter((x) => x.entry_id === b.id).reduce((a, x) => a + x.amount, 0);
        // inkl. Übertrag aus dem Vormonat (Rest „mitnehmen“)
        const total = b.amount + (state.budget_carry?.[b.id] ?? 0);
        const rest = total - spent;
        const pct = Math.min(100, Math.round((spent / Math.max(1, total)) * 100));
        return (
          <div key={b.id} className="budget-dash-item">
            <div className="budget-dash-main">
              <span className={`budget-dash-rest ${rest < 0 ? 'negative' : ''}`}>{rest >= 0 ? euro(rest) : `− ${euro(-rest)}`}</span>
              <span className="muted">{rest >= 0 ? 'noch übrig' : 'drüber'} · {b.title} {euro(total)}</span>
            </div>
            <div className={`budget-bar ${rest < 0 ? 'over' : pct > 85 ? 'tight' : ''}`}><span style={{ width: `${pct}%` }} /></div>
            {rest > 0 && <small className="muted">≈ {euro(Math.floor(rest / daysLeft))} pro Tag für die restlichen {daysLeft} Tage</small>}
            {adding === b.id ? (
              <form className="budget-add" onSubmit={(e) => submit(e, b.id)}>
                <input value={amount} onChange={(e) => setAmount(e.target.value)} inputMode="decimal" placeholder="Betrag €" required aria-label="Betrag" autoFocus />
                <input value={note} onChange={(e) => setNote(e.target.value)} placeholder="z. B. Rewe" maxLength={100} aria-label="Notiz" />
                <PurchaseParts parts={parts} onChange={setParts} total={parseEuro(amount)} budget={b} budgets={budgets} />
                <button className="button primary small" disabled={busy}>Eintragen</button>
                <button type="button" className="link-button" onClick={() => { setAdding(null); setParts([]); }}>Abbrechen</button>
              </form>
            ) : (
              <button type="button" className="button small" onClick={() => setAdding(b.id)}><Icon name="plus" size={14} /> Einkauf eintragen</button>
            )}
          </div>
        );
      })}
      {error && <p className="error">{error}</p>}
    </NavCard>
  );
}
