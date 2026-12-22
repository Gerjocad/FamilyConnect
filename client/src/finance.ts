// Finanzen (Server: server/src/finance.js – gleiche Umrechnung)
import { useCallback, useEffect, useState } from 'react';
import { api } from './api';
import { onLiveChange } from './live';
import { useFamily } from './session';

export type FinanceKind = 'income' | 'expense' | 'adjustment';
export type FinanceInterval = 'monthly' | 'quarterly' | 'halfyearly' | 'yearly' | 'once' | 'plan';
export type FinanceMode = 'income' | 'remaining' | 'custom' | 'equal_left';

export interface FinanceEntry {
  id: number;
  /** null = gemeinsames Konto */
  owner_id: number | null;
  kind: FinanceKind;
  title: string;
  /** Cent; Zu-/Abschläge auch negativ */
  amount: number;
  interval: FinanceInterval;
  /** nur bei einmaligen Zahlungen: in diesem Monat (JJJJ-MM) */
  month: string | null;
  category: string;
  /** nur für mich sichtbar */
  private: boolean;
  created_by: number | null;
  /** gilt ab / bis einschließlich (JJJJ-MM), null = unbegrenzt */
  valid_from: string | null;
  valid_until: string | null;
  /** Abbuchungsmonat 1–12 bei vierteljährlich/halbjährlich/jährlich */
  due_month: number | null;
  /** Haushaltsgeld: echte Einkäufe werden darauf gebucht, der Rest kommt aufs Sparkonto */
  budget: boolean;
  /** Rest vom Budget: aufs Sparkonto (nach Bestätigung) oder in den nächsten Monat mitnehmen */
  rest_mode?: 'savings' | 'carry';
  carry_since?: string | null;
  /** Raten (interval 'plan'): jede Rate zählt in ihrem Monat */
  schedule: Installment[] | null;
  /** Ausgabe vom privaten Konto: personal (vom frei Verfügbaren) | fixed (eigene Fixkosten) | family (Familienkosten) */
  treatment: Treatment;
}
export type Treatment = 'personal' | 'fixed' | 'family';
export const TREATMENT_LABELS: Record<Treatment, { icon: string; label: string; hint: string }> = {
  family: { icon: '🤝', label: 'Teilen wir uns', hint: 'zählt wie die Miete zu den gemeinsamen Kosten – wer sie vom eigenen Konto zahlt, überweist dafür weniger aufs gemeinsame Konto' },
  fixed: { icon: '📌', label: 'Zahle ich allein – feste Kosten', hint: 'z. B. Altersvorsorge: zahlt nur diese Person, wird aber vor der Aufteilung vom Einkommen abgezogen (kleinerer Anteil an den gemeinsamen Kosten) und zählt nicht als frei verfügbar' },
  personal: { icon: '👤', label: 'Zahle ich allein – aus meinem freien Geld', hint: 'z. B. Fitnessstudio: zahlt nur diese Person – wird erst nach der Aufteilung von ihrer Hälfte abgezogen, der andere zahlt nichts mit' },
};
export interface Installment { date: string; amount: number }

export interface FinanceSpending { id: number; entry_id: number; date: string; amount: number; note: string; created_by: number | null }
export interface FinanceCheck { key: string; amount: number; done_by: number | null; done_at: string }

export interface FinanceSummary {
  /** berechneter Monat (JJJJ-MM) */
  month: string;
  shared_expenses: number;
  shared_income: number;
  /** was monatlich aufs gemeinsame Konto muss */
  needed: number;
  /** alle Familienkosten (gemeinsames Konto + privat bezahlte) */
  family: number;
  people: { user_id: number; income: number; expenses: number; fixed: number; family_paid: number; adjustments: number; share: number; part: number; transfer: number; left: number }[];
}

/** Eigenes Extrakonto fürs Ersparte – nur für den Besitzer sichtbar (Beträge in Cent) */
export interface FinanceSavings {
  id: number;
  name: string;
  /** rest = Betrag wird am Monatsende eingetragen (vom gemeinsamen Konto), fixed = fester Betrag */
  mode: 'rest' | 'fixed';
  amount: number;
  start_balance: number;
  /** Vorschlag für den Monat */
  planned: number;
  /** in diesem Monat abgehakt (wirklich überwiesen) oder null */
  done: number | null;
  /** Kontostand heute (Startstand + alles Abgehakte) */
  balance: number;
  /** Kontostand am Ende des gezeigten Monats */
  balance_until: number;
}

export interface FinanceState {
  /** Übertrag aus den Vormonaten je Budget (Cent, auch negativ) */
  budget_carry: Record<string, number>;
  savings: FinanceSavings[];
  people: { id: number; name: string }[];
  settings: { mode: FinanceMode; shares: Record<string, number> };
  entries: FinanceEntry[];
  summary: FinanceSummary;
  /** Überweisungen im Vormonat (für „Dauerauftrag anpassen“) */
  previous: { month: string; transfers: Record<string, number> };
  spending: FinanceSpending[];
  checks: FinanceCheck[];
}

export const INTERVAL_LABELS: Record<FinanceInterval, string> = { monthly: 'monatlich', quarterly: 'vierteljährlich', halfyearly: 'halbjährlich', yearly: 'jährlich', once: 'einmalig', plan: 'in Raten' };
const MONTHS: Record<Exclude<FinanceInterval, 'once' | 'plan'>, number> = { monthly: 1, quarterly: 3, halfyearly: 6, yearly: 12 };
export const MONTH_NAMES = ['Januar', 'Februar', 'März', 'April', 'Mai', 'Juni', 'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember'];

type Timed = Pick<FinanceEntry, 'amount' | 'interval' | 'month'> & Partial<Pick<FinanceEntry, 'valid_from' | 'valid_until' | 'due_month' | 'schedule'>>;
/** Gilt der Eintrag im Monat `month`? */
export const activeIn = (e: Timed, month: string) => (!e.valid_from || e.valid_from <= month) && (!e.valid_until || month <= e.valid_until);
/** Betrag im Monat `month` (JJJJ-MM): einmalige Zahlungen voll in ihrem Monat, sonst umgerechnet */
export const perMonth = (e: Timed, month: string) =>
  !activeIn(e, month) ? 0
    : e.interval === 'plan' ? (e.schedule ?? []).filter((p) => p.date.startsWith(month)).reduce((a, p) => a + p.amount, 0)
    : e.interval === 'once' ? (e.month === month ? e.amount : 0) : Math.round(e.amount / MONTHS[e.interval]);
/** Wird die Zahlung in diesem Monat wirklich abgebucht? */
export function dueIn(e: Timed, month: string) {
  if (!activeIn(e, month)) return false;
  if (e.interval === 'once') return e.month === month;
  if (e.interval === 'plan') return (e.schedule ?? []).some((p) => p.date.startsWith(month));
  if (e.interval === 'monthly') return true;
  if (!e.due_month) return false;
  const step = MONTHS[e.interval];
  return (((Number(month.slice(5)) - e.due_month) % step) + step) % step === 0;
}

export const thisMonth = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
};
/** „2026-11“ → „November 2026“ */
export const monthName = (month: string) =>
  new Date(Number(month.slice(0, 4)), Number(month.slice(5)) - 1, 1).toLocaleDateString('de-DE', { month: 'long', year: 'numeric' });
export const shiftMonth = (month: string, by: number) => {
  const d = new Date(Number(month.slice(0, 4)), Number(month.slice(5)) - 1 + by, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
};

const euroFmt = new Intl.NumberFormat('de-DE', { style: 'currency', currency: 'EUR' });
/** 123456 → „1.234,56 €“ */
export const euro = (cents: number) => euroFmt.format(cents / 100);

/** „1.234,5“, „12.50“, „-20“ → Cent; null, wenn es keine Zahl ist */
export function parseEuro(text: string): number | null {
  let t = text.replace(/[€\s]/g, '');
  if (t.includes(',')) t = t.replace(/\./g, '').replace(',', '.');
  if (!/^-?\d+(\.\d{1,2})?$/.test(t)) return null;
  return Math.round(Number(t) * 100);
}

/** Finanzen, berechnet für den Monat `month` (JJJJ-MM) */
export function useFinance(month: string) {
  const { family } = useFamily();
  const base = `/families/${family.id}/finance`;
  const [state, setState] = useState<FinanceState | null>(null);
  const [error, setError] = useState<string | null>(null);
  const reload = useCallback(async () => {
    try {
      setState(await api<FinanceState>(`${base}?month=${month}`));
      setError(null);
    } catch (err) {
      setError((err as Error).message);
    }
  }, [base, month]);
  useEffect(() => {
    void reload();
    return onLiveChange((resource) => resource === 'finance' && void reload());
  }, [reload]);
  const save = async (data: Partial<FinanceEntry> & { from_month?: string }, id?: number) => {
    await api(id ? `${base}/entries/${id}` : `${base}/entries`, { method: id ? 'PATCH' : 'POST', body: data });
    await reload();
  };
  const remove = async (id: number) => {
    await api(`${base}/entries/${id}`, { method: 'DELETE' });
    await reload();
  };
  const setSettings = async (settings: FinanceState['settings']) => {
    await api(`${base}/settings`, { method: 'PUT', body: settings });
    await reload();
  };
  const addSpending = async (data: { entry_id: number; date: string; amount: number; note: string; parts?: { entry_id: number | null; amount: number }[] }) => {
    await api(`${base}/spending`, { method: 'POST', body: data });
    await reload();
  };
  const updateSpending = async (id: number, data: { entry_id: number; date: string; amount: number; note: string; parts?: { entry_id: number | null; amount: number }[] }) => {
    await api(`${base}/spending/${id}`, { method: 'PUT', body: data });
    await reload();
  };
  const removeSpending = async (id: number) => {
    await api(`${base}/spending/${id}`, { method: 'DELETE' });
    await reload();
  };
  const setCheck = async (key: string, done: boolean, amount = 0) => {
    await api(`${base}/checks`, { method: 'PUT', body: { month, key, done, amount } });
    await reload();
  };
  type SavingsData = Partial<Pick<FinanceSavings, 'name' | 'mode' | 'amount' | 'start_balance'>>;
  const addSavings = async (data: SavingsData) => {
    await api(`${base}/savings`, { method: 'POST', body: data });
    await reload();
  };
  const setSavings = async (id: number, data: SavingsData) => {
    await api(`${base}/savings/${id}`, { method: 'PUT', body: data });
    await reload();
  };
  const removeSavings = async (id: number) => {
    await api(`${base}/savings/${id}`, { method: 'DELETE' });
    await reload();
  };
  return { state, error, save, remove, setSettings, addSpending, updateSpending, removeSpending, setCheck, addSavings, setSavings, removeSavings };
}
