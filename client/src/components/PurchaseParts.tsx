import { euro, parseEuro, type FinanceEntry } from '../finance';

export interface PurchasePart { amount: string; target: string }

/** Einzelne Positionen aus einem Einkauf herausnehmen – auf ein anderes Budget oder auf keins */
export function PurchaseParts({ parts, onChange, total, budget, budgets }: {
  parts: PurchasePart[];
  onChange(parts: PurchasePart[]): void;
  /** Gesamtbetrag des Einkaufs in Cent (null = noch nichts eingegeben) */
  total: number | null;
  /** das Budget, auf das der Einkauf gebucht wird */
  budget: FinanceEntry;
  budgets: FinanceEntry[];
}) {
  const others = budgets.filter((b) => b.id !== budget.id);
  const split = parts.reduce((a, p) => a + (parseEuro(p.amount) ?? 0), 0);
  const set = (i: number, part: Partial<PurchasePart>) => onChange(parts.map((p, j) => (j === i ? { ...p, ...part } : p)));
  return (
    <div className="purchase-parts">
      {parts.map((p, i) => (
        <div key={i} className="purchase-part">
          <span className="muted">davon</span>
          <input value={p.amount} onChange={(e) => set(i, { amount: e.target.value })} inputMode="decimal" placeholder="€" aria-label={`Position ${i + 1} Betrag`} />
          <span className="muted">auf</span>
          <select value={p.target} onChange={(e) => set(i, { target: e.target.value })} aria-label={`Position ${i + 1} Budget`}>
            {others.map((b) => <option key={b.id} value={b.id}>{b.title}</option>)}
            <option value="">kein Budget</option>
          </select>
          <button type="button" className="icon-button subtle" aria-label="Position entfernen" onClick={() => onChange(parts.filter((_, j) => j !== i))}>×</button>
        </div>
      ))}
      <div className="purchase-parts-foot">
        <button type="button" className="link-button" onClick={() => onChange([...parts, { amount: '', target: others[0] ? String(others[0].id) : '' }])}>
          ＋ Position abziehen
        </button>
        {parts.length > 0 && total !== null && (
          <small className={split > total ? 'negative' : 'muted'}>
            {split > total ? 'Positionen sind mehr als der Einkauf' : <>auf {budget.title}: <b>{euro(total - split)}</b></>}
          </small>
        )}
      </div>
    </div>
  );
}

/** Positionen für den Server: nur ausgefüllte; null, wenn ein Betrag ungültig ist */
export function partsForServer(parts: PurchasePart[]): { entry_id: number | null; amount: number }[] | null {
  const out: { entry_id: number | null; amount: number }[] = [];
  for (const p of parts) {
    if (!p.amount.trim()) continue;
    const cents = parseEuro(p.amount);
    if (cents === null || cents <= 0) return null;
    out.push({ entry_id: p.target ? Number(p.target) : null, amount: cents });
  }
  return out;
}
