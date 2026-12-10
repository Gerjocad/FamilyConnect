// Autos: Kilometerstand, Wartungsplan, Serviceheft (Server: server/src/cars.js)
import { useCallback, useEffect, useState } from 'react';
import { api } from './api';
import { onLiveChange } from './live';
import { useFamily } from './session';

export type CarMake = 'ford' | 'mercedes' | 'other';
export const MAKE_LABEL: Record<CarMake, string> = { ford: 'Ford', mercedes: 'Mercedes-Benz', other: 'Andere Marke' };

export interface CarTaskStatus {
  /** base: kein Serviceheft-Eintrag, sondern „noch nie gemacht“ bzw. „ab dann gerechnet“ */
  last: { date: string; km: number | null; base?: 'never' | 'from' } | null;
  due_date: string | null;
  due_km: number | null;
  km_left: number | null;
  km_date: string | null;
  /** was zuerst kommt: Datum oder (geschätzter) Tag, an dem die km erreicht sind */
  when: string | null;
  level: 'unknown' | 'ok' | 'soon' | 'overdue';
}

export interface CarTask {
  id: number;
  title: string;
  emoji: string;
  every_km: number | null;
  every_months: number | null;
  /** feste Monate, z. B. „4,10“ für den Reifenwechsel */
  months: string;
  /** fester nächster Termin, z. B. TÜV laut Plakette */
  next_date: string | null;
  hint: string;
  /** null, solange noch kein Kilometerstand eingetragen ist */
  status: CarTaskStatus | null;
}

export interface CarLogEntry {
  id: number;
  task_id: number | null;
  title: string;
  date: string;
  km: number | null;
  /** Cent */
  cost: number | null;
  note: string;
}

export interface Car {
  id: number;
  name: string;
  make: CarMake;
  model: string;
  plate: string;
  first_registration: string | null;
  notes: string;
  /** Fahrzeugschein Feld 2.1 / erste 3 Zeichen von 2.2 */
  hsn: string;
  tsn: string;
  fuel: string;
  kw: number | null;
  km: number | null;
  km_date: string | null;
  km_per_year: number;
  /** true = noch geschätzt (zu wenige Einträge) */
  km_estimated: boolean;
  tasks: CarTask[];
  /** empfohlene Punkte, die fehlen */
  missing_defaults: string[];
  log: CarLogEntry[];
}

/** Treffer aus dem KBA-Verzeichnis */
export interface KbaType {
  manufacturer: string;
  brand: string;
  name: string;
  /** Typschlüssel vergeben am */
  since: string;
  fuel: string | null;
  kw: number | null;
  ccm: number | null;
  make: CarMake;
}

/** „FOCUS,FOCUS(5-DOOR SEDAN)“ → „Focus“, „GOLF GTI“ → „Golf GTI“, „A 180 CDI“ bleibt */
export function kbaModelName(t: KbaType) {
  const first = t.name.split(/[,;]/)[0].trim();
  return first.replace(/\p{Lu}{4,}/gu, (w) => w[0] + w.slice(1).toLowerCase());
}

/** „92 kW (125 PS) · 999 cm³ · Benzin“ */
export function kbaDetails(t: { kw: number | null; ccm?: number | null; fuel: string | null }) {
  return [t.kw && `${t.kw} kW (${Math.round(t.kw * 1.35962)} PS)`, t.ccm && `${t.ccm.toLocaleString('de-DE')} cm³`, t.fuel].filter(Boolean).join(' · ');
}

export const formatKm = (km: number) => `${km.toLocaleString('de-DE')} km`;

export function useCars() {
  const { family } = useFamily();
  const base = `/families/${family.id}/cars`;
  const [cars, setCars] = useState<Car[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const reload = useCallback(async () => {
    try {
      setCars(await api<Car[]>(base));
      setError(null);
    } catch (err) {
      setError((err as Error).message);
    }
  }, [base]);
  useEffect(() => {
    void reload();
    return onLiveChange((resource) => resource === 'cars' && void reload());
  }, [reload]);

  const call = async (path: string, method: string, body?: unknown) => {
    await api(base + path, { method, body });
    await reload();
  };
  return {
    cars, error,
    lookup: (hsn: string, tsn: string) => api<KbaType[]>(`${base}/lookup?hsn=${encodeURIComponent(hsn)}&tsn=${encodeURIComponent(tsn)}`, { timeoutMs: 120_000 }),
    addCar: async (data: Partial<Car>) => {
      const car = await api<Car>(base, { method: 'POST', body: data });
      await reload();
      return car;
    },
    updateCar: (id: number, data: Partial<Car>) => call(`/${id}`, 'PATCH', data),
    removeCar: (id: number) => call(`/${id}`, 'DELETE'),
    addMileage: (id: number, km: number, date?: string) => call(`/${id}/mileage`, 'POST', { km, date }),
    saveTask: (id: number, data: Partial<CarTask>, taskId?: number) =>
      call(taskId ? `/${id}/tasks/${taskId}` : `/${id}/tasks`, taskId ? 'PATCH' : 'POST', data),
    removeTask: (id: number, taskId: number) => call(`/${id}/tasks/${taskId}`, 'DELETE'),
    setBase: (id: number, taskId: number, mode: 'never' | 'now' | null) => call(`/${id}/tasks/${taskId}/base`, 'POST', { mode }),
    addDefaults: (id: number) => call(`/${id}/tasks/defaults`, 'POST'),
    addLog: (id: number, data: { task_id?: number | null; title?: string; date: string; km?: number | null; cost?: number | null; note?: string }) =>
      call(`/${id}/log`, 'POST', data),
    removeLog: (id: number, logId: number) => call(`/${id}/log/${logId}`, 'DELETE'),
  };
}
