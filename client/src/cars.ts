// Autos: Kilometerstand, Wartungsplan, Serviceheft (Server: server/src/cars.js)
import { useCallback, useEffect, useState } from 'react';
import { api } from './api';
import { onLiveChange } from './live';
import { useFamily } from './session';

export type CarMake = 'ford' | 'mercedes' | 'other';
export const MAKE_LABEL: Record<CarMake, string> = { ford: 'Ford', mercedes: 'Mercedes-Benz', other: 'Andere Marke' };

export interface CarTaskStatus {
  last: { date: string; km: number | null } | null;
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
  km: number | null;
  km_date: string | null;
  km_per_year: number;
  /** true = noch geschätzt (zu wenige Einträge) */
  km_estimated: boolean;
  tasks: CarTask[];
  log: CarLogEntry[];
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
    addLog: (id: number, data: { task_id?: number | null; title?: string; date: string; km?: number | null; cost?: number | null; note?: string }) =>
      call(`/${id}/log`, 'POST', data),
    removeLog: (id: number, logId: number) => call(`/${id}/log/${logId}`, 'DELETE'),
  };
}
