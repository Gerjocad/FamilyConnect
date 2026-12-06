import { randomBytes, scryptSync, timingSafeEqual, createHash } from 'node:crypto';

// Gleiche Auswahl wie unter Familie & Profil → Meine Farbe
export const COLORS = ['#e8590c', '#1c7ed6', '#2f9e44', '#c2255c', '#7048e8', '#0c8599'];

export function hashPassword(password) {
  const salt = randomBytes(16);
  const hash = scryptSync(password, salt, 64);
  return `${salt.toString('hex')}:${hash.toString('hex')}`;
}

export function verifyPassword(password, stored) {
  const [saltHex, hashHex] = stored.split(':');
  const expected = Buffer.from(hashHex, 'hex');
  const actual = scryptSync(password, Buffer.from(saltHex, 'hex'), expected.length);
  return timingSafeEqual(expected, actual);
}

export function hashToken(token) {
  return createHash('sha256').update(token).digest('hex');
}

/** Gerät aus dem User-Agent, z. B. „Android-App“, „Chrome (Windows)“ */
export function deviceName(ua = '') {
  if (/FamilyConnect|; wv\)/.test(ua)) return 'Android-App';
  const os = /Android/.test(ua) ? 'Android' : /iPhone|iPad/.test(ua) ? 'iPhone/iPad' : /Windows/.test(ua) ? 'Windows' : /Mac OS/.test(ua) ? 'Mac' : /Linux/.test(ua) ? 'Linux' : '';
  const browser = /Edg\//.test(ua) ? 'Edge' : /Firefox\//.test(ua) ? 'Firefox' : /Silk/.test(ua) ? 'Silk' : /Chrome\//.test(ua) ? 'Chrome' : /Safari\//.test(ua) ? 'Safari' : 'Browser';
  return os ? `${browser} (${os})` : browser;
}

export function createSession(db, userId, device = '') {
  const token = randomBytes(32).toString('hex');
  db.prepare("INSERT INTO sessions (token_hash, user_id, device, last_seen) VALUES (?, ?, ?, datetime('now'))").run(hashToken(token), userId, device.slice(0, 80));
  return token;
}

export function userForToken(db, token) {
  if (!token) return null;
  const hash = hashToken(token);
  const row = db
    .prepare(
      `SELECT u.id, u.name, u.email, u.color, u.initials, u.theme, u.beta, u.dashboard, s.last_seen AS _seen FROM sessions s
       JOIN users u ON u.id = s.user_id WHERE s.token_hash = ?`
    )
    .get(hash);
  if (!row) return null;
  // „zuletzt benutzt“ für die Geräteliste – höchstens alle 10 Minuten schreiben
  if (!row._seen || Date.now() - Date.parse(`${row._seen.replace(' ', 'T')}Z`) > 10 * 60 * 1000) {
    db.prepare("UPDATE sessions SET last_seen = datetime('now') WHERE token_hash = ?").run(hash);
  }
  const { _seen, ...user } = row;
  return user;
}

export function randomColor() {
  return COLORS[Math.floor(Math.random() * COLORS.length)];
}

export function generateInviteCode() {
  // Ohne leicht verwechselbare Zeichen (0/O, 1/I)
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const bytes = randomBytes(8);
  return Array.from(bytes, (b) => alphabet[b % alphabet.length]).join('');
}

function bearerToken(req) {
  const header = req.get('authorization') ?? '';
  if (header.startsWith('Bearer ')) return header.slice(7);
  // EventSource kann keine Header setzen, daher Fallback auf Query-Parameter
  return typeof req.query.token === 'string' ? req.query.token : null;
}

export function requireUser(db) {
  return (req, res, next) => {
    const token = bearerToken(req);
    const user = userForToken(db, token);
    if (!user) return res.status(401).json({ error: 'Nicht angemeldet' });
    req.user = user;
    req.token = token;
    next();
  };
}

export function requireMember(db) {
  return (req, res, next) => {
    const familyId = Number(req.params.familyId);
    const membership = db
      .prepare('SELECT role FROM memberships WHERE family_id = ? AND user_id = ?')
      .get(familyId, req.user.id);
    if (!membership) return res.status(403).json({ error: 'Kein Mitglied dieser Familie' });
    req.familyId = familyId;
    req.role = membership.role;
    next();
  };
}
