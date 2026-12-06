// Schule: Zeiten der Schulstunden pro Familie und Erinnerungen an Klassenarbeiten.
import { Router } from 'express';
import { parseKey, todayKey } from './dates.js';

// Übliche Zeiten – lassen sich in der App ändern
export const DEFAULT_PERIODS = [
  ['08:00', '08:45'], ['08:50', '09:35'], ['09:55', '10:40'], ['10:45', '11:30'],
  ['11:45', '12:30'], ['12:35', '13:20'], ['13:30', '14:15'], ['14:20', '15:05'],
].map(([start, end]) => ({ start, end }));

const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;
const KIND_LABEL = { exam: 'Klassenarbeit', test: 'Test', presentation: 'Referat', other: 'Termin' };

export function periodsOf(db, familyId) {
  const row = db.prepare('SELECT school_periods FROM families WHERE id = ?').get(familyId);
  try {
    const list = JSON.parse(row?.school_periods ?? 'null');
    if (Array.isArray(list) && list.length) return list;
  } catch { /* Standard */ }
  return DEFAULT_PERIODS;
}

export function schoolRouter(db, { auth, member, publish }) {
  const router = Router();
  router.get('/api/families/:familyId/school-periods', auth, member, (req, res) => {
    res.json(periodsOf(db, req.familyId));
  });
  router.put('/api/families/:familyId/school-periods', auth, member, (req, res) => {
    if (req.role === 'child') return res.status(403).json({ error: 'Die Zeiten stellen die Eltern ein' });
    const list = req.body;
    if (!Array.isArray(list) || list.length < 1 || list.length > 12
      || !list.every((p) => p && TIME_RE.test(p.start) && TIME_RE.test(p.end) && p.start < p.end))
      return res.status(400).json({ error: 'Bitte für jede Stunde Beginn und Ende (HH:MM) angeben' });
    const clean = list.map(({ start, end }) => ({ start, end }));
    db.prepare('UPDATE families SET school_periods = ? WHERE id = ?').run(JSON.stringify(clean), req.familyId);
    publish(req.familyId, 'school-periods');
    res.json(clean);
  });
  return router;
}

const daysBetween = (from, to) => Math.round((parseKey(to) - parseKey(from)) / 86_400_000);

// Ab 17 Uhr: 3 Tage vorher „Zeit zum Lernen“, am Vortag „Morgen“ – an das Kind und wer es eingetragen hat
export function checkExamReminders(db, push, now = new Date()) {
  if (now.getHours() < 17) return;
  const today = todayKey(now);
  const exams = db.prepare("SELECT * FROM school_exams WHERE date > ? AND date <= date(?, '+3 days')").all(today, today);
  for (const exam of exams) {
    const left = daysBetween(today, exam.date);
    if (left !== 1 && left !== 3) continue;
    const key = `${today}:${left}`;
    if (exam.reminded === key) continue;
    db.prepare('UPDATE school_exams SET reminded = ? WHERE id = ?').run(key, exam.id);
    const kind = KIND_LABEL[exam.kind] ?? 'Klassenarbeit';
    push?.notify([...new Set([exam.member_id, exam.created_by])].filter(Boolean), {
      title: left === 1 ? `📝 Morgen: ${kind} ${exam.subject}` : `📝 In 3 Tagen: ${kind} ${exam.subject}`,
      body: [exam.topic, left === 3 ? 'Zeit zum Lernen 💪' : 'Viel Erfolg! 🍀'].filter(Boolean).join(' · '),
      path: '/schule',
    });
  }
}
