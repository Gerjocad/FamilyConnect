// Übungen für die Kinder (Server: server/src/exercises.js)
import { useCallback, useEffect, useState } from 'react';
import { api } from './api';
import { onLiveChange } from './live';
import { useFamily } from './session';

export type ExerciseKind = 'choice' | 'number' | 'text' | 'truefalse';
export const KIND_LABEL: Record<ExerciseKind, string> = { number: 'Zahl', choice: 'Auswahl', truefalse: 'Wahr/Falsch', text: 'Wort' };
export const SUBJECTS = [
  { label: 'Mathe', emoji: '🔢' }, { label: 'Deutsch', emoji: '📖' }, { label: 'Englisch', emoji: '🇬🇧' },
  { label: 'Sachkunde', emoji: '🌍' }, { label: 'Türkisch', emoji: '🇹🇷' }, { label: 'Religion', emoji: '🕌' }, { label: 'Sonstiges', emoji: '💡' },
];

/** Aufgabe zum Bearbeiten (Entwurf von der KI oder selbst geschrieben) */
export interface DraftTask {
  kind: ExerciseKind;
  question: string;
  choices: string[];
  /** bei Auswahl der Text der richtigen Antwort, bei Wahr/Falsch „wahr“/„falsch“ */
  answer: string;
  alternatives: string[];
  hint: string;
  explanation: string;
}

export interface Draft { title: string; emoji: string; tasks: DraftTask[] }

export interface ExerciseSet {
  id: number;
  member_id: number;
  title: string;
  subject: string;
  emoji: string;
  /** Punkte pro richtiger Aufgabe */
  points: number;
  request: string;
  finished_at: string | null;
  created_at: string;
  total: number;
  done: number;
  correct: number;
  earned: number;
}

export interface ExerciseTask {
  id: number;
  kind: ExerciseKind;
  question: string;
  choices: string[];
  attempts: number;
  given: string | null;
  /** null = noch offen */
  correct: boolean | null;
  final: boolean;
  hint: string;
  /** erst wenn fertig (Kinder) bzw. immer (Eltern) */
  solution?: string;
  explanation?: string;
  draft?: DraftTask;
  /** nur für Eltern: Wiederholung einer früher falsch beantworteten Aufgabe */
  repeat?: boolean;
}

export interface ExerciseDetail extends ExerciseSet { tasks: ExerciseTask[] }

export interface AnswerResult { task: ExerciseTask; points: number; finished: boolean }

export function useExercises() {
  const { family } = useFamily();
  const base = `/families/${family.id}/exercises`;
  const [sets, setSets] = useState<ExerciseSet[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const reload = useCallback(async () => {
    try {
      setSets(await api<ExerciseSet[]>(base));
      setError(null);
    } catch (err) {
      setError((err as Error).message);
    }
  }, [base]);
  useEffect(() => {
    void reload();
    return onLiveChange((resource) => resource === 'exercises' && void reload());
  }, [reload]);
  return {
    sets, error, base,
    aiEnabled: () => api<{ enabled: boolean }>(`${base}/ai`),
    generate: (data: { member_id: number | null; subject: string; topic: string; count: number; grade: string }) =>
      api<Draft>(`${base}/generate`, { method: 'POST', body: data, timeoutMs: 180_000 }),
    /** wie viele früher falsch beantwortete Aufgaben je Kind zum Wiederholen anstehen */
    repeats: (memberIds: number[], subject: string) =>
      api<{ counts: Record<number, number> }>(`${base}/repeats?member_ids=${memberIds.join(',')}&subject=${encodeURIComponent(subject)}`),
    create: async (data: Draft & { member_ids: number[]; subject: string; points: number; request: string; repeats: boolean }) => {
      const created = await api<ExerciseSet[]>(base, { method: 'POST', body: data });
      await reload();
      return created;
    },
    remove: async (id: number) => {
      await api(`${base}/${id}`, { method: 'DELETE' });
      await reload();
    },
  };
}

export function useExercise(id: number) {
  const { family } = useFamily();
  const base = `/families/${family.id}/exercises/${id}`;
  const [set, setSet] = useState<ExerciseDetail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const reload = useCallback(async () => {
    try {
      setSet(await api<ExerciseDetail>(base));
      setError(null);
    } catch (err) {
      setError((err as Error).message);
    }
  }, [base]);
  useEffect(() => {
    void reload();
  }, [reload]);
  const answer = async (taskId: number, given: string) => {
    const result = await api<AnswerResult>(`${base}/tasks/${taskId}/answer`, { method: 'POST', body: { given } });
    setSet((s) => s && { ...s, tasks: s.tasks.map((t) => (t.id === taskId ? result.task : t)) });
    return result;
  };
  return { set, error, reload, answer };
}

export const emptyTask = (kind: ExerciseKind = 'number'): DraftTask => ({
  kind, question: '', choices: kind === 'choice' ? ['', '', ''] : [], answer: kind === 'truefalse' ? 'wahr' : '', alternatives: [], hint: '', explanation: '',
});
