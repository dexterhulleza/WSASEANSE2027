'use strict';
/*
 * WorldSkills ASEAN Special Edition 2027 — Skills Registry
 * Self-hosted server: Node.js 22+ standard library only (http, crypto, node:sqlite).
 * Data lives in DATA_DIR (SQLite database + uploaded files).
 */
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { DatabaseSync } = require('node:sqlite');

/* ------------------------------------------------------------------ config */
const CFG = {
  port: Number(process.env.PORT ?? 3000),
  host: process.env.HOST || '0.0.0.0',
  dataDir: process.env.DATA_DIR || path.join(__dirname, 'data'),
  tz: process.env.APP_TIMEZONE || 'Asia/Manila',
  cookieSecure: process.env.COOKIE_SECURE !== 'false',
  trustProxy: process.env.TRUST_PROXY === 'true',
  allowSignup: process.env.ALLOW_SIGNUP !== 'false',
  sessionDays: Number(process.env.SESSION_DAYS) || 7,
  maxUpload: 20 * 1024 * 1024,
  publicDir: path.join(__dirname, 'public'),
};
const UPLOAD_DIR = path.join(CFG.dataDir, 'uploads');
fs.mkdirSync(UPLOAD_DIR, { recursive: true });

/* --------------------------------------------------------------- constants */
const COUNTRIES = { BN: 'Brunei Darussalam', KH: 'Cambodia', ID: 'Indonesia', LA: 'Lao PDR', MY: 'Malaysia', MM: 'Myanmar', PH: 'Philippines', SG: 'Singapore', TH: 'Thailand', TL: 'Timor-Leste', VN: 'Viet Nam' };
const STAGES = ['Interest', 'Provisional', 'Definitive'];
const DECISIONS = ['Pending', 'Accepted', 'Reserve', 'Withdrawn'];
const SKILL_STATUS = ['Proposed', 'Official', 'TBD', 'Demo Skill', 'Withdrawn'];
const DEFAULT_ROLES = [
  { id: 'od', name: 'Official Delegate', max: 1 },
  { id: 'td', name: 'Technical Delegate', max: 1 },
  { id: 'tda', name: 'Technical Delegate Assistant', max: 2 },
  { id: 'tl', name: 'Team Leader', max: 10 },
];
const DEFAULT_SECTORS = ['Construction and Building Technology', 'Creative Arts and Fashion', 'Information and Communication Technology',
  'Manufacturing and Engineering Technology', 'Social and Personal Services', 'Transportation and Logistics'];
const DEFAULT_SETTINGS = {
  hostCountries: ['SG', 'TH', 'PH'],
  sectors: DEFAULT_SECTORS,
  windowStart: '2027-08-02',
  windowEnd: '2027-09-30',
  registration: {
    Interest: { open: '2026-10-30', close: '2026-11-20' },
    Provisional: { open: '2026-12-07', close: '2027-01-08' },
    Definitive: { open: '2027-03-19', close: '2027-04-30' },
  },
  roles: DEFAULT_ROLES,
  // general rule: a skill is an Official Skill when at least this many competitors
  // from at least this many countries take part; otherwise it is TBD.
  // teamAs: 'members' counts each team member as a competitor, 'team' counts a team as one.
  minParticipation: { competitors: 5, countries: 3, teamAs: 'members' },
  delegationReg: { open: '2026-10-30', close: '2027-04-30' },
};
// [host, skill, team size (team skills only), sector index in DEFAULT_SECTORS]
const SEED_SKILLS = [
  ['SG', '3D Digital Game Art', 0, 1], ['SG', 'Cloud Computing', 0, 2], ['SG', 'Software Applications Development', 0, 2], ['SG', 'Web Technology', 0, 2],
  ['TH', 'Welding', 0, 3], ['TH', 'Mechatronics', 2, 3], ['TH', 'Mobile Robotics', 2, 3],
  ['PH', 'Electrical Installations', 0, 0], ['PH', 'Plumbing and Heating', 0, 0], ['PH', 'Cooking', 0, 4], ['PH', 'Graphic Design Technology', 0, 1],
  ['PH', 'Hotel Reception', 0, 4], ['PH', 'Restaurant Service', 0, 4], ['PH', 'IT Network Systems Administration', 0, 2],
  ['PH', 'Refrigeration and Air Conditioning', 0, 0], ['PH', 'Industry 4.0', 2, 3], ['PH', 'Mechanical Engineering CAD', 0, 3],
];
const UPLOAD_TYPES = {
  'application/pdf': 'pdf', 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp',
  'text/csv': 'csv', 'text/plain': 'txt', 'text/markdown': 'md', 'application/json': 'json',
};
const INLINE_TYPES = new Set(['application/pdf', 'image/png', 'image/jpeg', 'image/webp']);

/* ---------------------------------------------------------------- database */
const db = new DatabaseSync(path.join(CFG.dataDir, 'registry.db'));
db.exec(`
  PRAGMA journal_mode = WAL;
  PRAGMA busy_timeout = 5000;
  PRAGMA foreign_keys = ON;
  CREATE TABLE IF NOT EXISTS users (
    id TEXT PRIMARY KEY, email TEXT NOT NULL UNIQUE, name TEXT NOT NULL, pass TEXT NOT NULL,
    role TEXT NOT NULL, country TEXT, status TEXT NOT NULL, must_change INTEGER NOT NULL DEFAULT 0,
    created_at INTEGER NOT NULL, last_login INTEGER);
  CREATE TABLE IF NOT EXISTS sessions (token_hash TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, expires INTEGER NOT NULL);
  CREATE TABLE IF NOT EXISTS kv (key TEXT PRIMARY KEY, value TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS skills (id TEXT PRIMARY KEY, data TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS entries (id TEXT PRIMARY KEY, data TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS delegates (id TEXT PRIMARY KEY, data TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS hosts (id TEXT PRIMARY KEY, data TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS meetings (id TEXT PRIMARY KEY, data TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS files (
    id TEXT PRIMARY KEY, scope TEXT NOT NULL, target TEXT NOT NULL, name TEXT NOT NULL, kind TEXT,
    mime TEXT NOT NULL, size INTEGER NOT NULL, by TEXT, at INTEGER NOT NULL);
  CREATE TABLE IF NOT EXISTS log (id INTEGER PRIMARY KEY AUTOINCREMENT, at INTEGER NOT NULL, by TEXT, as_ TEXT, action TEXT, detail TEXT);
  CREATE INDEX IF NOT EXISTS files_target ON files(scope, target);
`);
const TABLES = new Set(['skills', 'entries', 'delegates', 'hosts', 'meetings']);
const store = {
  all(t) { if (!TABLES.has(t)) throw new Error('bad table'); return db.prepare(`SELECT id, data FROM ${t}`).all().map((r) => ({ ...JSON.parse(r.data), id: r.id })); },
  get(t, id) { if (!TABLES.has(t)) throw new Error('bad table'); const r = db.prepare(`SELECT data FROM ${t} WHERE id = ?`).get(id); return r ? { ...JSON.parse(r.data), id } : null; },
  put(t, id, obj) {
    if (!TABLES.has(t)) throw new Error('bad table');
    const { id: _i, docs: _d, ...rest } = obj;
    db.prepare(`INSERT INTO ${t} (id, data) VALUES (?, ?) ON CONFLICT(id) DO UPDATE SET data = excluded.data`).run(id, JSON.stringify(rest));
  },
  del(t, id) { if (!TABLES.has(t)) throw new Error('bad table'); db.prepare(`DELETE FROM ${t} WHERE id = ?`).run(id); },
};
function getSettings() {
  const r = db.prepare('SELECT value FROM kv WHERE key = ?').get('settings');
  const s = r ? JSON.parse(r.value) : {};
  return { ...DEFAULT_SETTINGS, ...s };
}
function putSettings(s) {
  db.prepare('INSERT INTO kv (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value').run('settings', JSON.stringify(s));
}

/* ----------------------------------------------------------------- helpers */
class HttpError extends Error { constructor(status, message) { super(message); this.status = status; } }
const fail = (status, message) => { throw new HttpError(status, message); };
const newId = () => crypto.randomBytes(9).toString('base64url');
const sha256 = (s) => crypto.createHash('sha256').update(s).digest('hex');
const today = () => new Intl.DateTimeFormat('en-CA', { timeZone: CFG.tz, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
const isDate = (s) => s === '' || /^\d{4}-\d{2}-\d{2}$/.test(s);
const str = (v, max = 200) => String(v ?? '').trim().slice(0, max);
const emailOk = (e) => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(e);
function int(v, label) {
  if (v === '' || v === null || v === undefined) return '';
  const n = Number(v);
  if (!Number.isInteger(n) || n < 0 || n > 1000) fail(400, `${label} must be a whole number.`);
  return n;
}
const slug = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'item';
const dayDiff = (a, b) => Math.round((Date.parse(b + 'T00:00:00Z') - Date.parse(a + 'T00:00:00Z')) / 86400000);

function hashPassword(pw) {
  const salt = crypto.randomBytes(16);
  const h = crypto.scryptSync(pw, salt, 64);
  return `s1$${salt.toString('base64')}$${h.toString('base64')}`;
}
function checkPassword(pw, stored) {
  const [v, s, h] = String(stored).split('$');
  if (v !== 's1' || !s || !h) return false;
  const calc = crypto.scryptSync(String(pw), Buffer.from(s, 'base64'), 64);
  const hb = Buffer.from(h, 'base64');
  return hb.length === calc.length && crypto.timingSafeEqual(hb, calc);
}
function tempPassword() {
  const abc = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789';
  return Array.from(crypto.randomBytes(12), (b) => abc[b % abc.length]).join('');
}

/* -------------------------------------------------------------- permission */
const isActive = (u) => !!u && u.status === 'active';
const isCentral = (u) => isActive(u) && u.role === 'central';
const isCountry = (u) => isActive(u) && u.role === 'country' && !!u.country;
const isHostCountry = (c, st) => (st.hostCountries || []).includes(c);
function currentStage(st) {
  const t = today(), r = st.registration || {};
  return STAGES.find((s) => r[s] && r[s].open && r[s].close && t >= r[s].open && t <= r[s].close) || null;
}
function delegOpen(st) { const r = st.delegationReg || {}, t = today(); return !!(r.open && r.close && t >= r.open && t <= r.close); }
const canEditSkill = (u, sk, st) => isCentral(u) || (isCountry(u) && u.country === sk.host && isHostCountry(sk.host, st));
const canEditEntry = (u, e) => isCentral(u) || (isCountry(u) && u.country === e.country);
const canDecide = (u, e, sk, st) => isCentral(u) || (isCountry(u) && !!sk && u.country === sk.host && isHostCountry(sk.host, st));
const canSeeEntry = (u, e, sk) => isCentral(u) || (isCountry(u) && (e.country === u.country || (!!sk && sk.host === u.country)));
const canManageDelegation = (u, c) => isCentral(u) || (isCountry(u) && u.country === c);
const decisionOf = (e) => e.decision || 'Pending';
const actorCountry = (u, bodyCountry) => {
  if (isCentral(u)) { if (!COUNTRIES[bodyCountry]) fail(400, 'Choose a valid country.'); return bodyCountry; }
  if (!isCountry(u)) fail(403, 'Your account is waiting for approval by the Central Secretariat.');
  return u.country;
};

/* ------------------------------------------------------------------ events */
const listeners = new Set();
function broadcast() { for (const res of listeners) res.write(`event: change\ndata: ${Date.now()}\n\n`); }
setInterval(() => { for (const res of listeners) res.write(': ping\n\n'); }, 25000).unref();
function logAct(u, as, action, detail) {
  db.prepare('INSERT INTO log (at, by, as_, action, detail) VALUES (?, ?, ?, ?, ?)').run(Date.now(), u ? u.id : null, as || '', action, String(detail || '').slice(0, 400));
}
function changed(u, as, action, detail) { logAct(u, as, action, detail); broadcast(); }
const asOf = (u, c) => (isCentral(u) ? (c ? `CENTRAL:${c}` : 'CENTRAL') : (u && u.country) || '');

/* ---------------------------------------------------------------- sessions */
function parseCookies(req) {
  const out = {};
  for (const part of String(req.headers.cookie || '').split(';')) {
    const i = part.indexOf('='); if (i < 0) continue;
    out[part.slice(0, i).trim()] = decodeURIComponent(part.slice(i + 1).trim());
  }
  return out;
}
function sessionUser(req) {
  const tok = parseCookies(req).sid; if (!tok) return null;
  const row = db.prepare('SELECT u.* FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token_hash = ? AND s.expires > ?').get(sha256(tok), Date.now());
  if (!row || row.status === 'disabled') return null;
  return row;
}
function startSession(res, userId) {
  const tok = crypto.randomBytes(32).toString('base64url');
  const expires = Date.now() + CFG.sessionDays * 86400000;
  db.prepare('INSERT INTO sessions (token_hash, user_id, expires) VALUES (?, ?, ?)').run(sha256(tok), userId, expires);
  db.prepare('DELETE FROM sessions WHERE expires < ?').run(Date.now());
  db.prepare('UPDATE users SET last_login = ? WHERE id = ?').run(Date.now(), userId);
  res.setHeader('Set-Cookie', `sid=${tok}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${CFG.sessionDays * 86400}${CFG.cookieSecure ? '; Secure' : ''}`);
}
function endSession(req, res) {
  const tok = parseCookies(req).sid;
  if (tok) db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(sha256(tok));
  res.setHeader('Set-Cookie', `sid=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0${CFG.cookieSecure ? '; Secure' : ''}`);
}
const userPublic = (u) => u && { id: u.id, name: u.name, email: u.email, role: u.role, country: u.country || '', status: u.status, mustChange: !!u.must_change };

/* -------------------------------------------------------------- rate limit */
const attempts = new Map();
function clientIp(req) {
  if (CFG.trustProxy && req.headers['x-forwarded-for']) return String(req.headers['x-forwarded-for']).split(',')[0].trim();
  return req.socket.remoteAddress || '';
}
function rateLimit(req, bucket, max = 10, windowMs = 15 * 60000) {
  const key = bucket + '|' + clientIp(req), now = Date.now();
  const a = attempts.get(key);
  if (!a || a.reset < now) { attempts.set(key, { n: 1, reset: now + windowMs }); return; }
  if (++a.n > max) fail(429, 'Too many attempts. Wait 15 minutes and try again.');
}
setInterval(() => { const now = Date.now(); for (const [k, v] of attempts) if (v.reset < now) attempts.delete(k); }, 60000).unref();

/* ------------------------------------------------------------------ router */
const routes = [];
function route(method, pattern, handler, opts = {}) {
  const keys = [];
  const re = new RegExp('^' + pattern.replace(/:(\w+)/g, (_, k) => { keys.push(k); return '([^/]+)'; }) + '$');
  routes.push({ method, re, keys, handler, auth: opts.auth || 'active', raw: !!opts.raw });
}
function readBody(req, limit) {
  return new Promise((resolve, reject) => {
    let size = 0; const chunks = [];
    req.on('data', (c) => { size += c.length; if (size > limit) { reject(new HttpError(413, 'The request is too large.')); req.destroy(); } else chunks.push(c); });
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}
function send(res, status, obj) {
  const body = JSON.stringify(obj);
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(body);
}

/* =================================================================== AUTH */
route('POST', '/api/auth/login', ({ req, res, body }) => {
  rateLimit(req, 'login');
  const email = str(body.email, 160).toLowerCase(), password = String(body.password || '');
  const u = db.prepare('SELECT * FROM users WHERE email = ?').get(email);
  if (!u || !checkPassword(password, u.pass)) fail(401, 'Email or password is incorrect.');
  if (u.status === 'disabled') fail(403, 'This account is disabled. Contact the Central Secretariat.');
  startSession(res, u.id);
  return { ok: true };
}, { auth: 'none' });

route('POST', '/api/auth/logout', ({ req, res }) => { endSession(req, res); return { ok: true }; }, { auth: 'none' });

route('POST', '/api/auth/register', ({ req, res, body }) => {
  if (!CFG.allowSignup) fail(403, 'Sign-up is closed. Ask the Central Secretariat to create your account.');
  rateLimit(req, 'register', 5, 60 * 60000);
  const name = str(body.name, 100), email = str(body.email, 160).toLowerCase(), password = String(body.password || ''), country = str(body.country, 4);
  if (!name) fail(400, 'Enter your full name.');
  if (!emailOk(email)) fail(400, 'Enter a valid email address.');
  if (password.length < 10) fail(400, 'Use a password of at least 10 characters.');
  if (!COUNTRIES[country]) fail(400, 'Choose your country.');
  if (db.prepare('SELECT 1 FROM users WHERE email = ?').get(email)) fail(409, 'An account with this email already exists. Sign in instead.');
  const id = newId();
  db.prepare('INSERT INTO users (id, email, name, pass, role, country, status, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
    .run(id, email, name, hashPassword(password), 'country', country, 'pending', Date.now());
  startSession(res, id);
  changed({ id }, country, 'Requested access', `${name} · ${COUNTRIES[country]}`);
  return { ok: true };
}, { auth: 'none' });

route('POST', '/api/auth/password', ({ user, body }) => {
  const cur = String(body.current || ''), next = String(body.next || '');
  if (!checkPassword(cur, user.pass)) fail(400, 'Your current password is incorrect.');
  if (next.length < 10) fail(400, 'Use a new password of at least 10 characters.');
  if (next === cur) fail(400, 'Choose a password different from the current one.');
  db.prepare('UPDATE users SET pass = ?, must_change = 0 WHERE id = ?').run(hashPassword(next), user.id);
  logAct(user, user.country || 'CENTRAL', 'Changed password', user.name);
  return { ok: true };
}, { auth: 'any' });

/* ================================================================== STATE */
route('GET', '/api/state', ({ user }) => {
  const st = getSettings();
  const fileRows = db.prepare('SELECT id, scope, target, name, kind, size, by, at FROM files ORDER BY at').all();
  const filesFor = (scope, target) => fileRows.filter((f) => f.scope === scope && f.target === target).map(({ scope: _s, target: _t, ...f }) => f);
  const tdOf = {}; for (const d of store.all('delegates')) if (d.role === 'td' && !tdOf[d.country]) tdOf[d.country] = d.name;
  const expertOf = (skillId, c) => { const e = store.all('entries').find((x) => x.skillId === skillId && x.country === c && x.expert && !['Withdrawn', 'Reserve'].includes(decisionOf(x))); return e ? e.expert : ''; };
  // recorded skill officials carry the current names: the Technical Delegate for the chair, the entry's expert for the others
  const enteredIds = new Set(store.all('entries').map((e) => e.skillId));
  const skills = store.all('skills').map((s) => ({ ...s, docs: filesFor('skill', s.id), entered: enteredIds.has(s.id), inMeeting: skillInMeeting(s),
    ...(s.officials ? { officialNames: { jc: tdOf[s.officials.jc] || '', ce: expertOf(s.id, s.officials.ce), dce: expertOf(s.id, s.officials.dce) } } : {}) }));
  const skillMap = new Map(skills.map((s) => [s.id, s]));
  const hosts = {};
  for (const h of store.all('hosts')) hosts[h.id] = { ...h, docs: filesFor('host', h.id) };
  for (const f of fileRows) if (f.scope === 'host' && !hosts[f.target]) hosts[f.target] = { docs: filesFor('host', f.target) };
  const allEntries = store.all('entries');
  const stats = {};
  for (const sk of skills) {
    const mine = allEntries.filter((e) => e.skillId === sk.id);
    const live = mine.filter((e) => !['Withdrawn', 'Reserve'].includes(decisionOf(e)));
    stats[sk.id] = { n: live.length, countries: new Set(live.map((e) => e.country)).size, accepted: mine.filter((e) => decisionOf(e) === 'Accepted').length };
  }
  const liveAll = allEntries.filter((e) => !['Withdrawn', 'Reserve'].includes(decisionOf(e)));
  const totals = { entries: liveAll.length, countries: new Set(liveAll.map((e) => e.country)).size };
  const out = { me: userPublic(user), today: today(), settings: st, signupAllowed: CFG.allowSignup, skills, hosts, stats, totals, entries: [], delegates: [], people: {} };
  if (isActive(user)) {
    out.entries = allEntries.filter((e) => canSeeEntry(user, e, skillMap.get(e.skillId))).map((e) => ({ ...e, docs: filesFor('entry', e.id) }));
    out.delegates = store.all('delegates').filter((d) => isCentral(user) || d.country === user.country);
    for (const r of db.prepare("SELECT id, name FROM users WHERE status != 'pending'").all()) out.people[r.id] = r.name;
    out.meetings = meetingsFor(user);
  }
  if (isCentral(user)) {
    out.users = db.prepare('SELECT id, name, email, role, country, status, created_at AS createdAt, last_login AS lastLogin FROM users ORDER BY status, role, country, name').all();
    for (const r of out.users) out.people[r.id] = r.name;
    out.log = db.prepare('SELECT at, by, as_ AS "as", action, detail FROM log ORDER BY id DESC LIMIT 150').all();
  }
  return out;
}, { auth: 'any' });

route('GET', '/api/events', ({ req, res }) => {
  res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store', Connection: 'keep-alive', 'X-Accel-Buffering': 'no' });
  res.write(': connected\n\n');
  listeners.add(res);
  req.on('close', () => listeners.delete(res));
  return undefined; // keep open
}, { auth: 'any' });

/* ================================================================== USERS */
function countCentral(exceptId) {
  return db.prepare("SELECT COUNT(*) AS n FROM users WHERE role = 'central' AND status = 'active' AND id != ?").get(exceptId || '').n;
}
route('POST', '/api/users', ({ user, body }) => {
  if (!isCentral(user)) fail(403, 'Only the Central Secretariat manages accounts.');
  const name = str(body.name, 100), email = str(body.email, 160).toLowerCase(), role = body.role === 'central' ? 'central' : 'country', country = role === 'country' ? str(body.country, 4) : null;
  if (!name) fail(400, 'Enter the full name.');
  if (!emailOk(email)) fail(400, 'Enter a valid email address.');
  if (role === 'country' && !COUNTRIES[country]) fail(400, 'Choose the country.');
  if (db.prepare('SELECT 1 FROM users WHERE email = ?').get(email)) fail(409, 'An account with this email already exists.');
  const pw = tempPassword(), id = newId();
  db.prepare('INSERT INTO users (id, email, name, pass, role, country, status, must_change, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?)')
    .run(id, email, name, hashPassword(pw), role, country, 'active', Date.now());
  changed(user, 'CENTRAL', 'Created account', `${name} · ${role === 'central' ? 'Central Secretariat' : COUNTRIES[country]}`);
  return { ok: true, id, password: pw };
});
route('PUT', '/api/users/:id', ({ user, params, body }) => {
  if (!isCentral(user)) fail(403, 'Only the Central Secretariat manages accounts.');
  const u = db.prepare('SELECT * FROM users WHERE id = ?').get(params.id); if (!u) fail(404, 'Account not found.');
  const role = body.role === 'central' ? 'central' : body.role === 'country' ? 'country' : u.role;
  const status = ['active', 'pending', 'disabled'].includes(body.status) ? body.status : u.status;
  const country = role === 'country' ? (body.country !== undefined ? str(body.country, 4) : u.country) : null;
  if (role === 'country' && !COUNTRIES[country]) fail(400, 'Choose the country.');
  if (u.id === user.id && (role !== 'central' || status !== 'active')) fail(400, "You can't remove your own Central Secretariat access.");
  if (u.role === 'central' && u.status === 'active' && (role !== 'central' || status !== 'active') && countCentral(u.id) === 0) fail(400, 'Keep at least one active Central Secretariat account.');
  db.prepare('UPDATE users SET role = ?, country = ?, status = ? WHERE id = ?').run(role, country, status, u.id);
  if (status === 'disabled') db.prepare('DELETE FROM sessions WHERE user_id = ?').run(u.id);
  const what = u.status === 'pending' && status === 'active' ? 'Approved account' : 'Updated account';
  changed(user, 'CENTRAL', what, `${u.name} · ${role === 'central' ? 'Central Secretariat' : COUNTRIES[country]} · ${status}`);
  return { ok: true };
});
route('POST', '/api/users/:id/reset-password', ({ user, params }) => {
  if (!isCentral(user)) fail(403, 'Only the Central Secretariat manages accounts.');
  const u = db.prepare('SELECT * FROM users WHERE id = ?').get(params.id); if (!u) fail(404, 'Account not found.');
  const pw = tempPassword();
  db.prepare('UPDATE users SET pass = ?, must_change = 1 WHERE id = ?').run(hashPassword(pw), u.id);
  db.prepare('DELETE FROM sessions WHERE user_id = ?').run(u.id);
  logAct(user, 'CENTRAL', 'Reset password', u.name);
  return { ok: true, password: pw };
});
route('DELETE', '/api/users/:id', ({ user, params }) => {
  if (!isCentral(user)) fail(403, 'Only the Central Secretariat manages accounts.');
  const u = db.prepare('SELECT * FROM users WHERE id = ?').get(params.id); if (!u) fail(404, 'Account not found.');
  if (u.id === user.id) fail(400, "You can't delete your own account.");
  if (u.role === 'central' && u.status === 'active' && countCentral(u.id) === 0) fail(400, 'Keep at least one active Central Secretariat account.');
  db.prepare('DELETE FROM users WHERE id = ?').run(u.id);
  changed(user, 'CENTRAL', 'Deleted account', u.name);
  return { ok: true };
});

/* =============================================================== SETTINGS */
route('PUT', '/api/settings', ({ user, body }) => {
  if (!isCentral(user)) fail(403, 'Only the Central Secretariat changes settings.');
  const st = getSettings();
  const ws = str(body.windowStart, 10), we = str(body.windowEnd, 10);
  if (!isDate(ws) || !isDate(we)) fail(400, 'Enter valid dates.');
  if (ws && we && we < ws) fail(400, 'The competition window must close after it opens.');
  const hosts = Array.isArray(body.hostCountries) ? body.hostCountries.filter((c) => COUNTRIES[c]) : st.hostCountries;
  const registration = {};
  for (const s of STAGES) {
    const o = str(body.registration?.[s]?.open, 10), c = str(body.registration?.[s]?.close, 10);
    if (!isDate(o) || !isDate(c)) fail(400, `Enter valid dates for the ${s} stage.`);
    if ((o && !c) || (!o && c)) fail(400, `Set both dates for the ${s} stage, or neither.`);
    if (o && c && c < o) fail(400, `The ${s} stage must close after it opens.`);
    registration[s] = { open: o, close: c };
  }
  for (let i = 1; i < STAGES.length; i++) {
    const p = registration[STAGES[i - 1]], q = registration[STAGES[i]];
    if (p.close && q.open && q.open <= p.close) fail(400, `The ${STAGES[i]} stage must open after the ${STAGES[i - 1]} stage closes.`);
  }
  let mp = st.minParticipation || DEFAULT_SETTINGS.minParticipation;
  if (body.minParticipation && typeof body.minParticipation === 'object') {
    const n = (v, label) => { const x = Number(v); if (!Number.isInteger(x) || x < 1 || x > 500) fail(400, `${label} must be a whole number from 1 to 500.`); return x; };
    mp = { competitors: n(body.minParticipation.competitors, 'Minimum competitors'), countries: n(body.minParticipation.countries, 'Minimum countries'),
      teamAs: body.minParticipation.teamAs === 'team' ? 'team' : 'members' };
    if (mp.countries > Object.keys(COUNTRIES).length) fail(400, `There are only ${Object.keys(COUNTRIES).length} member countries.`);
  }
  putSettings({ ...st, windowStart: ws, windowEnd: we, hostCountries: [...new Set(hosts)], registration, minParticipation: mp });
  changed(user, 'CENTRAL', 'Updated settings', `Hosts: ${hosts.join(', ') || 'none'} · minimum participation ${mp.competitors} competitors from ${mp.countries} countries (team counts as ${mp.teamAs === 'team' ? '1' : 'its members'}) · ${STAGES.map((s) => `${s} ${registration[s].open || '–'} to ${registration[s].close || '–'}`).join('; ')}`);
  return { ok: true };
});
route('PUT', '/api/settings/delegation', ({ user, body }) => {
  if (!isCentral(user)) fail(403, 'Only the Central Secretariat changes settings.');
  const st = getSettings();
  const o = str(body.delegationReg?.open, 10), c = str(body.delegationReg?.close, 10);
  if (!isDate(o) || !isDate(c)) fail(400, 'Enter valid registration dates.');
  if ((o && !c) || (!o && c)) fail(400, 'Set both registration dates, or neither.');
  if (o && c && c < o) fail(400, 'Registration must close after it opens.');
  if (!Array.isArray(body.roles)) fail(400, 'Roles are missing.');
  const known = new Map((st.roles || []).map((r) => [r.id, r]));
  const out = [];
  for (const r of body.roles) {
    const name = str(r.name, 60); if (!name) fail(400, 'Every role needs a name.');
    const max = Number(r.max); if (!Number.isInteger(max) || max < 0 || max > 200) fail(400, `Enter a whole number of places for ${name}.`);
    let id = r.id && known.has(r.id) ? r.id : null;
    if (!id) { const base = slug(name); id = base; let j = 2; while (known.has(id) || out.some((x) => x.id === id)) id = `${base}-${j++}`; }
    out.push({ id, name, max });
  }
  if (new Set(out.map((r) => r.name.toLowerCase())).size !== out.length) fail(400, 'Two roles have the same name.');
  const dels = store.all('delegates');
  for (const r of st.roles || []) if (!out.some((x) => x.id === r.id) && dels.some((d) => d.role === r.id)) fail(400, `${r.name} has people registered, so it can't be removed.`);
  putSettings({ ...st, roles: out, delegationReg: { open: o, close: c } });
  changed(user, 'CENTRAL', 'Updated delegation settings', `${out.map((r) => `${r.name} ${r.max}`).join(', ')} · open ${o || '–'} to ${c || '–'}`);
  return { ok: true };
});

/* Skill sectors: the Central Secretariat assigns each skill to one sector. The
   Provisional registration round calls skills sector by sector, A to Z. */
const sectorsOf = (st) => (Array.isArray(st.sectors) && st.sectors.length ? st.sectors : DEFAULT_SECTORS);
route('PUT', '/api/settings/sectors', ({ user, body }) => {
  if (!isCentral(user)) fail(403, 'Only the Central Secretariat changes settings.');
  const st = getSettings(), sectors = sectorsOf(st);
  if (!body.skills || typeof body.skills !== 'object') fail(400, 'Nothing to save.');
  const changes = [];
  for (const [id, raw] of Object.entries(body.skills)) {
    const sk = store.get('skills', id); if (!sk) fail(404, 'A skill was not found. Reload the page and try again.');
    const sector = str(raw, 80);
    if (sector && !sectors.includes(sector)) fail(400, `Unknown sector for ${sk.name}.`);
    if ((sk.sector || '') === sector) continue;
    store.put('skills', id, { ...sk, sector, updatedBy: user.id, updatedAt: Date.now() });
    changes.push(`${sk.name}: ${sector || 'none'}`);
  }
  if (changes.length) changed(user, 'CENTRAL', 'Assigned skill sectors', changes.join('; '));
  return { ok: true, changed: changes.length };
});

/* ================================================================= SKILLS */
function skillFromBody(body, old, user, st) {
  const host = old ? old.host : (isCentral(user) ? str(body.host, 4) : user.country);
  if (!COUNTRIES[host] || !isHostCountry(host, st)) fail(400, 'Only host countries can have skills.');
  if (!canEditSkill(user, { host }, st)) fail(403, "You can only manage your own country's skills.");
  const d = {
    host, name: str(body.name, 80), type: body.type === 'Team' ? 'Team' : 'Individual',
    city: str(body.city, 60), venue: str(body.venue, 120), c1: str(body.c1, 10), c3: str(body.c3, 10),
    workstations: int(body.workstations, 'Workstations'), min: int(body.min, 'Minimum entries'), max: int(body.max, 'Maximum entries'),
    infra: ['', 'Ready', 'In progress', 'Not started'].includes(body.infra) ? body.infra : '',
    consumables: ['', 'Yes', 'Partly', 'No'].includes(body.consumables) ? body.consumables : '',
    techLead: str(body.techLead, 120), workshopManager: str(body.workshopManager, 120), gaps: str(body.gaps, 600), notes: str(body.notes, 600),
  };
  d.teamSize = d.type === 'Team' ? int(body.teamSize, 'Team size') : '';
  if (!d.name) fail(400, 'Enter the skill name.');
  if (!isDate(d.c1) || !isDate(d.c3)) fail(400, 'Enter valid competition dates.');
  if (d.min !== '' && d.max !== '' && d.min > d.max) fail(400, "Minimum entries can't be more than the maximum.");
  if (d.max !== '' && d.workstations !== '' && d.max > d.workstations) fail(400, "Maximum entries can't be more than the workstations available.");
  if (d.c1 && d.c3 && d.c3 < d.c1) fail(400, 'C3 must be on or after C1.');
  for (const k of ['c1', 'c3']) if (d[k] && ((st.windowStart && d[k] < st.windowStart) || (st.windowEnd && d[k] > st.windowEnd))) fail(400, `Competition dates must fall between ${st.windowStart} and ${st.windowEnd}.`);
  const status = SKILL_STATUS.includes(body.status) ? body.status : (old ? old.status : 'Proposed');
  if (!isCentral(user) && status !== (old ? old.status || 'Proposed' : 'Proposed') && !['Proposed', 'Withdrawn'].includes(status)) fail(403, 'Only the Central Secretariat sets Official or Demo Skill.');
  d.status = status;
  d.open = isCentral(user) ? body.open !== false : (old ? old.open !== false : true);
  return d;
}
route('POST', '/api/skills', ({ user, body }) => {
  const st = getSettings(); const d = skillFromBody(body, null, user, st);
  const id = `${d.host.toLowerCase()}-${slug(d.name)}-${newId().slice(0, 4)}`;
  store.put('skills', id, { ...d, createdBy: user.id, createdAt: Date.now(), updatedBy: user.id, updatedAt: Date.now() });
  changed(user, asOf(user, d.host), 'Added skill', `${d.host} · ${d.name}`);
  return { ok: true, id, note: d.c1 && d.c3 && dayDiff(d.c1, d.c3) !== 2 ? 'C1 to C3 is usually three consecutive days.' : '' };
});
route('PUT', '/api/skills/:id', ({ user, params, body }) => {
  const st = getSettings(); const old = store.get('skills', params.id); if (!old) fail(404, 'Skill not found.');
  if (!canEditSkill(user, old, st)) fail(403, "You can only manage your own country's skills.");
  const d = skillFromBody(body, old, user, st);
  store.put('skills', old.id, { ...old, ...d, updatedBy: user.id, updatedAt: Date.now() });
  changed(user, asOf(user, d.host), 'Edited skill', `${d.host} · ${d.name}${(old.status || 'Proposed') !== d.status ? ` · status ${old.status || 'Proposed'} → ${d.status}` : ''}`);
  return { ok: true, note: d.c1 && d.c3 && dayDiff(d.c1, d.c3) !== 2 ? 'C1 to C3 is usually three consecutive days.' : '' };
});

/* A skill can be deleted once its host declines it (status Withdrawn) or the
   country is no longer a host. Central may delete it with its entries and
   files; the host country may delete its own withdrawn skill if nobody entered.
   A skill nobody has entered and no meeting has used yet (a registration round
   with answers or late changes, or an officials post) can be deleted by its
   host, or by Central, whatever its status. */
const skillDeletable = (sk, st) => sk.status === 'Withdrawn' || !isHostCountry(sk.host, st);
const skillEntered = (sk) => store.all('entries').some((e) => e.skillId === sk.id);
function skillInMeeting(sk) {
  for (const m of store.all('meetings')) for (const a of m.agenda || []) {
    if (a.kind === 'registration' && (Object.keys((((a.rounds || {})[sk.id]) || {}).answers || {}).length || (a.late || []).some((x) => x.skillId === sk.id))) return m.title;
    if (a.kind === 'officials') { const p = (a.posts || {})[sk.id]; if (p && (p.jc || p.ce || p.dce)) return m.title; if ((a.draws || []).some((d) => (d.skills || []).includes(sk.id))) return m.title; }
  }
  return '';
}
function deleteSkill(sk) {
  const ents = store.all('entries').filter((e) => e.skillId === sk.id);
  const files = db.prepare("SELECT id FROM files WHERE (scope = 'skill' AND target = ?)" + (ents.length ? ` OR (scope = 'entry' AND target IN (${ents.map(() => '?').join(',')}))` : '')).all(sk.id, ...ents.map((e) => e.id));
  db.exec('BEGIN');
  try {
    for (const e of ents) store.del('entries', e.id);
    for (const f of files) db.prepare('DELETE FROM files WHERE id = ?').run(f.id);
    store.del('skills', sk.id);
    db.exec('COMMIT');
  } catch (err) { db.exec('ROLLBACK'); throw err; }
  for (const f of files) fs.rmSync(path.join(UPLOAD_DIR, f.id), { force: true });
  return { entries: ents.length, files: files.length };
}
const deletedNote = (n) => (n.entries || n.files ? ` · removed ${n.entries} entr${n.entries === 1 ? 'y' : 'ies'} and ${n.files} document${n.files === 1 ? '' : 's'}` : '');
route('DELETE', '/api/skills/:id', ({ user, params }) => {
  const st = getSettings(); const sk = store.get('skills', params.id); if (!sk) fail(404, 'Skill not found.');
  if (!isCentral(user) && !(isCountry(user) && user.country === sk.host)) fail(403, "You can only delete your own country's skills.");
  if (!skillDeletable(sk, st)) {
    // an active skill of a host: only while nobody has entered it and no meeting has used it
    if (skillEntered(sk)) fail(400, 'Countries have entries in this skill, so it cannot be deleted. Set the status to Withdrawn first.');
    const mt = skillInMeeting(sk);
    if (mt) fail(400, `This skill has records in the meeting "${mt}", so it cannot be deleted. Set the status to Withdrawn first.`);
  } else if (!isCentral(user) && skillEntered(sk)) fail(400, 'Countries have entries in this skill. Ask the Central Secretariat to delete it.');
  const n = deleteSkill(sk);
  changed(user, asOf(user, sk.host), 'Deleted skill', `${sk.host} · ${sk.name}${isHostCountry(sk.host, st) ? '' : ' (no longer a host)'}${deletedNote(n)}`);
  return { ok: true, ...n };
});
route('DELETE', '/api/hosts/:c/skills', ({ user, params }) => {
  if (!isCentral(user)) fail(403, 'Only the Central Secretariat can do this.');
  const st = getSettings(), c = params.c;
  if (!COUNTRIES[c]) fail(404, 'Unknown country.');
  if (isHostCountry(c, st)) fail(400, `${COUNTRIES[c]} is still a host country. Untick it under Host countries first, or delete withdrawn skills one by one.`);
  const list = store.all('skills').filter((sk) => sk.host === c);
  if (!list.length) fail(400, `${COUNTRIES[c]} has no skills.`);
  const n = { entries: 0, files: 0 };
  for (const sk of list) { const r = deleteSkill(sk); n.entries += r.entries; n.files += r.files; }
  changed(user, asOf(user, c), 'Deleted skills of former host', `${c} · ${list.length} skill${list.length === 1 ? '' : 's'}: ${list.map((sk) => sk.name).join(', ')}${deletedNote(n)}`);
  return { ok: true, skills: list.length, ...n };
});

/* ================================================================== HOSTS */
route('PUT', '/api/hosts/:c', ({ user, params, body }) => {
  const st = getSettings(), c = params.c;
  if (!COUNTRIES[c] || !isHostCountry(c, st)) fail(400, 'Not a host country.');
  if (!isCentral(user) && !(isCountry(user) && user.country === c)) fail(403, "You can only edit your own host information.");
  const old = store.get('hosts', c) || {};
  store.put('hosts', c, { ...old, contact: str(body.contact, 120), email: str(body.email, 120), phone: str(body.phone, 40), cities: str(body.cities, 120), announcement: str(body.announcement, 600), updatedBy: user.id, updatedAt: Date.now() });
  changed(user, asOf(user, c), 'Edited host information', COUNTRIES[c]);
  return { ok: true };
});

/* ================================================================ ENTRIES */
route('POST', '/api/entries', ({ user, body }) => {
  const st = getSettings(); const country = actorCountry(user, str(body.country, 4));
  const cur = currentStage(st); if (!cur) fail(409, 'Registration is closed. Entries can be added only while a registration stage is open.');
  const sk = store.get('skills', str(body.skillId, 80)); if (!sk) fail(400, 'Choose a skill.');
  if (sk.status === 'Withdrawn' || sk.open === false) fail(409, 'This skill is not open for entries.');
  const e = { skillId: sk.id, country, competitors: str(body.competitors, 200), expert: str(body.expert, 100), notes: str(body.notes, 500), stage: cur, decision: 'Pending',
    createdBy: user.id, createdAt: Date.now(), updatedBy: user.id, updatedAt: Date.now() };
  if (cur === 'Definitive' && (!e.competitors || !e.expert)) fail(400, 'At the Definitive stage, enter the competitor name(s) and the expert name.');
  const id = newId(); store.put('entries', id, e);
  changed(user, asOf(user, country), 'Added entry', `${COUNTRIES[country]} → ${sk.host} ${sk.name} · ${cur}`);
  return { ok: true, id };
});
route('PUT', '/api/entries/:id', ({ user, params, body }) => {
  const st = getSettings(); const old = store.get('entries', params.id); if (!old) fail(404, 'Entry not found.');
  if (!canEditEntry(user, old)) fail(403, "You can only edit your own country's entries.");
  const cur = currentStage(st);
  if (!isCentral(user) && !cur) fail(409, 'Registration is closed. Your changes were not saved.');
  if (!isCentral(user) && decisionOf(old) === 'Withdrawn') fail(409, 'This entry was withdrawn.');
  const stage = cur && STAGES.indexOf(cur) > STAGES.indexOf(old.stage || 'Interest') ? cur : (old.stage || 'Interest');
  const e = { ...old, competitors: str(body.competitors, 200), expert: str(body.expert, 100), notes: str(body.notes, 500), stage, updatedBy: user.id, updatedAt: Date.now() };
  if (isCentral(user) && DECISIONS.includes(body.decision)) e.decision = body.decision;
  if (stage === 'Definitive' && (!e.competitors || !e.expert)) fail(400, 'At the Definitive stage, enter the competitor name(s) and the expert name.');
  store.put('entries', old.id, e);
  const sk = store.get('skills', old.skillId) || {};
  changed(user, asOf(user, old.country), 'Edited entry', `${COUNTRIES[old.country]} → ${sk.host} ${sk.name} · ${stage}${old.stage !== stage ? ` (was ${old.stage})` : ''}`);
  return { ok: true };
});
route('POST', '/api/entries/:id/decision', ({ user, params, body }) => {
  const st = getSettings(); const e = store.get('entries', params.id); if (!e) fail(404, 'Entry not found.');
  const sk = store.get('skills', e.skillId);
  if (!canDecide(user, e, sk, st)) fail(403, 'Only the host of this skill or the Central Secretariat records decisions.');
  if (!DECISIONS.includes(body.decision)) fail(400, 'Choose a decision.');
  const from = decisionOf(e);
  store.put('entries', e.id, { ...e, decision: body.decision, decidedBy: user.id, decidedAt: Date.now(), updatedBy: user.id, updatedAt: Date.now() });
  changed(user, asOf(user, sk && sk.host), 'Changed entry decision', `${COUNTRIES[e.country]} → ${sk ? `${sk.host} ${sk.name}` : 'skill'}: ${from} → ${body.decision}`);
  return { ok: true };
});
route('POST', '/api/entries/:id/withdraw', ({ user, params }) => {
  const e = store.get('entries', params.id); if (!e) fail(404, 'Entry not found.');
  if (!canEditEntry(user, e)) fail(403, "You can only withdraw your own country's entries.");
  store.put('entries', e.id, { ...e, decision: 'Withdrawn', updatedBy: user.id, updatedAt: Date.now() });
  const sk = store.get('skills', e.skillId) || {};
  changed(user, asOf(user, e.country), 'Withdrew entry', `${COUNTRIES[e.country]} → ${sk.host} ${sk.name}`);
  return { ok: true };
});

/* ============================================================== DELEGATES */
function delegateFields(body) {
  const d = { name: str(body.name, 100), position: str(body.position, 150), email: str(body.email, 120), phone: str(body.phone, 40), notes: str(body.notes, 400) };
  if (!d.name) fail(400, 'Enter the full name.');
  if (d.email && !emailOk(d.email)) fail(400, 'Check the email address.');
  return d;
}
route('POST', '/api/delegates', ({ user, body }) => {
  const st = getSettings(); const country = actorCountry(user, str(body.country, 4));
  if (!isCentral(user) && !delegOpen(st)) fail(409, 'Delegation registration is closed.');
  const role = (st.roles || []).find((r) => r.id === body.role); if (!role) fail(400, 'This role is no longer in use.');
  const used = store.all('delegates').filter((d) => d.country === country && d.role === role.id).length;
  if (used >= role.max) fail(409, `All ${role.max} ${role.name} place${role.max === 1 ? ' is' : 's are'} filled for ${COUNTRIES[country]}.`);
  const id = newId();
  store.put('delegates', id, { country, role: role.id, ...delegateFields(body), createdBy: user.id, createdAt: Date.now(), updatedBy: user.id, updatedAt: Date.now() });
  changed(user, asOf(user, country), 'Added delegate', `${COUNTRIES[country]} · ${role.name}`);
  return { ok: true, id };
});
route('PUT', '/api/delegates/:id', ({ user, params, body }) => {
  const st = getSettings(); const old = store.get('delegates', params.id); if (!old) fail(404, 'Not found.');
  if (!canManageDelegation(user, old.country)) fail(403, "You can only manage your own country's delegation.");
  if (!isCentral(user) && !delegOpen(st)) fail(409, 'Delegation registration is closed.');
  store.put('delegates', old.id, { ...old, ...delegateFields(body), updatedBy: user.id, updatedAt: Date.now() });
  changed(user, asOf(user, old.country), 'Edited delegate', `${COUNTRIES[old.country]} · ${(st.roles.find((r) => r.id === old.role) || {}).name || old.role}`);
  return { ok: true };
});
route('DELETE', '/api/delegates/:id', ({ user, params }) => {
  const st = getSettings(); const old = store.get('delegates', params.id); if (!old) fail(404, 'Not found.');
  if (!canManageDelegation(user, old.country)) fail(403, "You can only manage your own country's delegation.");
  if (!isCentral(user) && !delegOpen(st)) fail(409, 'Delegation registration is closed.');
  store.del('delegates', old.id);
  changed(user, asOf(user, old.country), 'Removed delegate', `${COUNTRIES[old.country]} · ${(st.roles.find((r) => r.id === old.role) || {}).name || old.role}`);
  return { ok: true };
});

/* =============================================================== MEETINGS */
// Organizing Committee meetings: roll call and voting on agenda items, one vote per
// member country, cast by any of that country's Country Secretariat accounts.
// The Central Secretariat runs the meeting. A country receives only what the
// meeting's settings allow it to see (see meetingView).
const CHOICE_SETS = {
  approve: { label: 'Approve / Abstain / Disapprove', options: { yes: 'Approve', abstain: 'Abstain', no: 'Disapprove' } },
  accept: { label: 'Accept / Abstain / Do not accept', options: { yes: 'Accept', abstain: 'Abstain', no: 'Do not accept' } },
  none: { label: 'For information (no vote)', options: {} },
};
const CHOICES = ['yes', 'abstain', 'no'];
const REMARKS_RULES = ['optional', 'required_dissent', 'off'];
const MEETING_DECISIONS = ['', 'approved', 'not_approved', 'deferred', 'noted'];
const MEETING_STATUS = ['upcoming', 'live', 'closed'];
const MEETING_DEFAULTS = {
  showAgenda: false,     // full agenda on country screens (otherwise only the item in hand)
  results: 'closed',     // when countries see a tally: 'closed' | 'decided' | 'hidden'
  showBreakdown: false,  // country-by-country votes and remarks, once a result is shown
  showProgress: true,    // "7 of 9 have voted" while voting is open
  allowChange: true,     // a country may change its vote until voting closes
  projector: 'auto',     // what the projector shows: 'auto' (the open item) | 'summary' | 'officials' | 'roll'
};
const memberCodes = () => Object.keys(COUNTRIES);

function optionsOf(item) {
  if (item.choiceSet === 'none') return {};
  const base = CHOICE_SETS[item.choiceSet].options, l = item.labels || {};
  return { yes: l.yes || base.yes, abstain: l.abstain || base.abstain, no: l.no || base.no };
}
function cleanLabels(v) {
  if (!v || typeof v !== 'object') return null;
  const out = {};
  for (const k of CHOICES) { const t = str(v[k], 40); if (t) out[k] = t; }
  return Object.keys(out).length ? out : null;
}
function getMeeting(id) {
  const m = store.get('meetings', id); if (!m) fail(404, 'Meeting not found.');
  m.settings = { ...MEETING_DEFAULTS, ...(m.settings || {}) };
  m.attendance = m.attendance || {}; m.agenda = m.agenda || [];
  return m;
}
function itemOf(m, itemId) { const it = m.agenda.find((a) => a.id === itemId); if (!it) fail(404, 'Agenda item not found.'); return it; }
const saveMeeting = (m) => store.put('meetings', m.id, { ...m, updatedAt: Date.now() });
const needCentral = (u) => { if (!isCentral(u)) fail(403, 'Only the Central Secretariat runs meetings.'); };
const needLive = (m) => { if (m.status !== 'live') fail(409, 'This meeting is not in session.'); };
function quorumOf(m) {
  const total = memberCodes().length, present = memberCodes().filter((c) => (m.attendance[c] || {}).present).length;
  const quorum = Math.floor(total / 2) + 1;
  return { present, total, quorum, quorumMet: present >= quorum };
}
function tallyOf(item) {
  const t = { yes: 0, abstain: 0, no: 0 };
  for (const v of Object.values(item.votes || {})) if (t[v.choice] !== undefined) t[v.choice]++;
  return t;
}
const resultsVisible = (m, a) => a.status === 'closed' && a.choiceSet !== 'none'
  && (m.settings.results === 'closed' || (m.settings.results === 'decided' && !!a.decision));
const itemNo = (m, it) => m.agenda.indexOf(it) + 1;
function closeItem(a) {
  a.status = 'closed'; a.closedAt = Date.now();
  if (a.kind === 'officials') a.current = null;
  if (a.kind === 'registration' && a.current) { const r = a.rounds[a.current]; if (r && r.status === 'open') { r.status = 'closed'; r.closedAt = Date.now(); } a.current = null; }
}

function meetingView(m, user, asCountry) {
  m = { ...m, settings: { ...MEETING_DEFAULTS, ...(m.settings || {}) }, attendance: m.attendance || {}, agenda: m.agenda || [] };
  const head = { id: m.id, title: m.title, date: m.date || '', venue: m.venue || '', status: m.status, notice: m.notice || '',
    attendanceOpen: !!m.attendanceOpen, settings: m.settings, ...quorumOf(m), agendaCount: m.agenda.length, createdAt: m.createdAt };
  if (isCentral(user) && !asCountry) {
    const reg = registryState().text;
    return { ...head, attendance: m.attendance, records: { ...meetingRecords(m), effects: meetingEffects(m).text, registry: reg },
      agenda: m.agenda.map((a0, i) => { const a = a0.kind === 'registration' ? effRound(a0) : a0.kind === 'officials' ? liveOfficials(a0) : a0; return { ...a, trail: undefined, no: i + 1, options: optionsOf(a), voted: Object.keys(a.votes || {}).length, tally: tallyOf(a),
        ...(a.kind === 'registration' || a.kind === 'officials' ? { reset: { records: itemRecords(m, a0).text, effects: meetingEffects(m, a0).text, registry: reg } } : {}),
        ...(a.kind === 'registration' ? { summary: roundSummary(a), late: lateView(a0), now: a.confirmed ? Object.fromEntries((a.queue || []).map((id) => [id, skillClass(a0, id, effAnswers(a0, id))])) : null } : {}), ...(a.kind === 'officials' ? { info: officialsInfo(a) } : {}) }; }) };
  }
  // the item that puts a round to the members carries every answer, so each member sees what it adopts
  const resultsFor = (a) => { const r = m.agenda.find((x) => x.id === a.adoptionOf); if (!r) return null; return r.kind === 'officials' ? officialsResults(r) : roundResults(r); };
  const c = asCountry || user.country, s = m.settings;
  const open = m.agenda.find((a) => a.status === 'open') || null;
  const lastClosed = open ? null : m.agenda.filter((a) => a.status === 'closed' && a.closedAt).sort((x, y) => y.closedAt - x.closedAt)[0] || null;
  const everything = s.showAgenda || m.status === 'closed';
  const agenda = [];
  m.agenda.forEach((a, i) => {
    const votes = a.votes || {}, myVote = votes[c] || null;
    if (!(everything || a === open || a === lastClosed || myVote)) return;
    if (a.kind === 'officials') {
      a = liveOfficials(a);
      const last = (a.draws || [])[a.draws.length - 1];
      agenda.push({ id: a.id, no: i + 1, kind: 'officials', title: a.title, description: a.description, choiceSet: 'none', status: a.status, openedAt: a.openedAt, closedAt: a.closedAt,
        myVote: null, options: {}, decision: '', queue: a.queue, current: a.current, neutral: a.neutral, posts: a.posts, jcConfirmed: a.jcConfirmed ? { at: a.jcConfirmed.at } : null,
        recorded: a.recorded ? { at: a.recorded.at } : null, adoptionId: a.adoptionId || null, draw: last ? { code: last.code, at: last.at, n: a.draws.length, notNeutral: last.notNeutral } : null, info: officialsInfo(a) });
      return;
    }
    if (a.kind === 'registration') {
      a = effRound(a);
      // a country sees the skill in hand, its own answers and how many have answered;
      // the totals per skill are on the projector and become visible here once a skill closes
      const sum = roundSummary(a);
      agenda.push({ id: a.id, no: i + 1, kind: 'registration', title: a.title, description: a.description, choiceSet: 'none', status: a.status, openedAt: a.openedAt, closedAt: a.closedAt,
        queue: a.queue, current: a.current, confirmed: a.confirmed ? { at: a.confirmed.at } : null, myVote: null, options: {}, decision: '', adoptionId: a.adoptionId || null,
        rounds: Object.fromEntries((a.queue || []).map((id) => { const r = a.rounds[id] || { answers: {} };
          return [id, { status: r.status, mine: (r.answers || {})[c] || null, answered: s.showProgress || r.status === 'closed' ? Object.keys(r.answers || {}).length : null,
            total: r.status === 'closed' ? sum[id] : null }]; })) });
      return;
    }
    const show = resultsVisible(m, a);
    agenda.push({ id: a.id, no: i + 1, title: a.title, description: a.description, choiceSet: a.choiceSet, remarksRule: a.remarksRule,
      options: optionsOf(a), status: a.status, openedAt: a.openedAt, closedAt: a.closedAt,
      decision: s.results !== 'hidden' || show || a.choiceSet === 'none' ? a.decision || '' : '',
      voted: (a.status === 'open' && s.showProgress) || show ? Object.keys(votes).length : null,
      tally: show ? tallyOf(a) : null,
      adoptionOf: a.adoptionOf || null, results: a.adoptionOf ? resultsFor(a) : null,
      votes: show && s.showBreakdown ? votes : null,
      myVote });
  });
  const lr = [...m.agenda].reverse().find((a) => a.kind === 'registration' && a.confirmed);
  const late = lr ? { item: lr.id, no: itemNo(m, lr), queue: lr.queue, mine: Object.fromEntries((lr.queue || []).map((id) => [id, effAnswers(lr, id)[c] || null])),
    changes: (lr.late || []).filter((x) => x.country === c).map((x) => ({ id: x.id, skillId: x.skillId, join: x.join, count: x.count, before: x.before, reason: x.reason, status: x.status, at: x.at, byCentral: !!x.byCentral })) } : null;
  return { ...head, attendance: { [c]: m.attendance[c] || { present: false } }, me: c, late,
    focus: { openId: open ? open.id : null, lastClosedId: lastClosed ? lastClosed.id : null }, agenda };
}
function meetingsFor(user) {
  if (!isActive(user) || !(isCentral(user) || isCountry(user))) return [];
  return store.all('meetings').sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0))
    .map((m) => meetingView(m, user));
}

function meetingFields(body, m) {
  const out = {};
  if ('title' in body) { out.title = str(body.title, 160); if (!out.title) fail(400, 'Enter the meeting title.'); }
  if ('date' in body) out.date = str(body.date, 80);
  if ('venue' in body) out.venue = str(body.venue, 120);
  if ('notice' in body) out.notice = str(body.notice, 300);
  if ('attendanceOpen' in body) out.attendanceOpen = !!body.attendanceOpen;
  if (body.settings && typeof body.settings === 'object') {
    const st = { ...m.settings };
    for (const k of ['showAgenda', 'showBreakdown', 'showProgress', 'allowChange']) if (k in body.settings) st[k] = !!body.settings[k];
    if (['closed', 'decided', 'hidden'].includes(body.settings.results)) st.results = body.settings.results;
    if (['auto', 'summary', 'officials', 'roll'].includes(body.settings.projector)) st.projector = body.settings.projector;
    out.settings = st;
  }
  return out;
}
route('POST', '/api/meetings', ({ user, body }) => {
  needCentral(user);
  const id = newId();
  const m = { id, title: '', date: '', venue: '', status: 'upcoming', notice: '', attendanceOpen: false, settings: { ...MEETING_DEFAULTS }, attendance: {}, agenda: [], createdBy: user.id, createdAt: Date.now() };
  Object.assign(m, meetingFields({ title: body.title, date: body.date, venue: body.venue }, m));
  let src = null;
  if (body.copyFrom) {
    src = getMeeting(str(body.copyFrom, 40));
    m.agenda = copyAgenda(src, body.items);
    if (body.copySettings !== false) m.settings = { ...MEETING_DEFAULTS, ...(src.settings || {}) };
  }
  saveMeeting(m);
  changed(user, 'CENTRAL', 'Created meeting', src ? `${m.title} · ${m.agenda.length} agenda item${m.agenda.length === 1 ? '' : 's'} copied from ${src.title}` : m.title);
  return { ok: true, id, copied: m.agenda.length };
});
route('PUT', '/api/meetings/:id', ({ user, params, body }) => {
  needCentral(user);
  const m = getMeeting(params.id);
  Object.assign(m, meetingFields(body, m));
  let what = 'Updated meeting';
  if (MEETING_STATUS.includes(body.status) && body.status !== m.status) {
    if (body.status === 'live') {
      const other = store.all('meetings').find((x) => x.id !== m.id && x.status === 'live');
      if (other) fail(409, `“${other.title}” is in session. Close it first.`);
      what = 'Started meeting';
    }
    if (body.status === 'closed') {
      m.attendanceOpen = false;
      for (const a of m.agenda) if (a.status === 'open') closeItem(a);
      what = 'Closed meeting';
    }
    if (body.status === 'upcoming') what = 'Moved meeting back to upcoming';
    m.status = body.status;
  }
  saveMeeting(m);
  changed(user, 'CENTRAL', what, m.title);
  return { ok: true };
});
/* What a meeting wrote to the registry, so that a reset can take it back. Each
   registration round and skill officials item keeps a trail: for each entry and
   skill it touched, the state before it first changed it (null for an entry it
   created). */
const trailOf = (x) => (x.trail = x.trail || { entries: {}, skills: {} });
function trailEntry(x, id, e) { const t = trailOf(x).entries; if (!(id in t)) t[id] = e ? { stage: e.stage, decision: e.decision, notes: e.notes || '' } : null; }
function trailSkill(x, sk, key) { const t = trailOf(x).skills, y = (t[sk.id] = t[sk.id] || {}); if (!(key in y)) y[key] = sk[key] === undefined ? null : sk[key]; }
/* Entries and skills changed by a meeting, or by one of its items (only): from the
   trails, and for things recorded before trails existed, from the marks left behind
   (entry source, the officials' meeting and item, late-change notes). */
function meetingEffects(m, only) {
  const items = only ? [only] : m.agenda, ids = new Set(items.map((a) => a.id)), t = { entries: {}, skills: {} };
  for (const tr of [...items.map((a) => a.trail), only ? null : m.trail]) if (tr) {
    for (const [k, v] of Object.entries(tr.entries || {})) if (!(k in t.entries)) t.entries[k] = v;
    for (const [k, v] of Object.entries(tr.skills || {})) { const y = (t.skills[k] = t.skills[k] || {}); for (const [kk, vv] of Object.entries(v)) if (!(kk in y)) y[kk] = vv; }
  }
  const mine = (src) => !!src && src.meeting === m.id && (!only || ids.has(src.item));
  const rounds = items.filter((a) => a.kind === 'registration'), late = rounds.length ? `Late change at ${m.title}` : null;
  const entries = store.all('entries'), skills = store.all('skills');
  const created = entries.filter((e) => (e.id in t.entries ? t.entries[e.id] === null : mine(e.source)));
  const changedE = entries.filter((e) => (e.id in t.entries ? t.entries[e.id] !== null : (late && !(e.source && e.source.meeting === m.id) && e.decision === 'Withdrawn' && String(e.notes || '').includes(late))));
  const oldStatus = {};
  for (const a of rounds) {
    for (const [id, to] of Object.entries((a.confirmed || {}).statuses || {})) oldStatus[id] = to;
    for (const x of a.late || []) if (x.applied && x.applied.status) oldStatus[x.skillId] = x.applied.status;
  }
  const status = skills.filter((sk) => { const x = t.skills[sk.id]; return x && 'status' in x ? (sk.status || 'Proposed') !== (x.status || 'Proposed') : !!oldStatus[sk.id] && sk.status === oldStatus[sk.id]; });
  const officials = skills.filter((sk) => { const x = t.skills[sk.id]; return x && 'officials' in x ? JSON.stringify(sk.officials || null) !== JSON.stringify(x.officials) : mine(sk.officials); });
  const parts = [created.length && `${created.length} entr${created.length === 1 ? 'y' : 'ies'} created`, changedE.length && `${changedE.length} entr${changedE.length === 1 ? 'y' : 'ies'} changed`,
    status.length && `${status.length} skill status${status.length === 1 ? '' : 'es'}`, officials.length && `officials recorded on ${officials.length} skill${officials.length === 1 ? '' : 's'}`].filter(Boolean);
  return { any: parts.length > 0, text: parts.join(', '), created, changed: changedE, status, officials, t };
}
// take back what the meeting wrote to the registry (call inside a transaction)
function undoMeeting(m, user, fx) {
  const now = Date.now(), stamp = { updatedBy: user.id, updatedAt: now }, late = ` · Late change at ${m.title}`, late0 = `Late change at ${m.title}`;
  const files = [];
  for (const e of fx.created) {
    for (const f of db.prepare("SELECT id FROM files WHERE scope = 'entry' AND target = ?").all(e.id)) { db.prepare('DELETE FROM files WHERE id = ?').run(f.id); files.push(f.id); }
    store.del('entries', e.id);
  }
  for (const e of fx.changed) {
    const prev = fx.t.entries[e.id] || { decision: 'Pending', notes: String(e.notes || '').split(late).join('').split(late0).join('') };
    store.put('entries', e.id, { ...e, ...prev, ...stamp });
  }
  for (const sk of fx.status) { const x = fx.t.skills[sk.id]; store.put('skills', sk.id, { ...store.get('skills', sk.id), status: x && 'status' in x ? x.status || 'Proposed' : 'Proposed', ...stamp }); }
  for (const sk of fx.officials) {
    const x = fx.t.skills[sk.id], cur = { ...store.get('skills', sk.id), ...stamp };
    if (x && 'officials' in x && x.officials) cur.officials = x.officials; else delete cur.officials;
    store.put('skills', sk.id, cur);
  }
  return files;
}
// what a meeting holds that would be lost with it
function meetingRecords(m) {
  const votes = m.agenda.reduce((t, a) => t + Object.keys(a.votes || {}).length, 0);
  const decisions = m.agenda.filter((a) => a.decision).length;
  const rounds = m.agenda.filter((a) => a.kind === 'registration' && (hasAnswers(a) || a.confirmed)).length;
  const draws = m.agenda.filter((a) => a.kind === 'officials' && ((a.draws || []).length || a.recorded)).length;
  const present = Object.values(m.attendance || {}).filter((x) => x && x.present).length;
  const parts = [votes && `${votes} vote${votes === 1 ? '' : 's'}`, decisions && `${decisions} decision${decisions === 1 ? '' : 's'}`,
    rounds && `${rounds} registration round${rounds === 1 ? '' : 's'} with answers`, draws && `${draws} skill officials draw${draws === 1 ? '' : 's'}`,
    present && `attendance of ${present} countr${present === 1 ? 'y' : 'ies'}`].filter(Boolean);
  return { any: parts.length > 0, text: parts.join(', '), votes, decisions, rounds, draws, present };
}
route('DELETE', '/api/meetings/:id', ({ user, params, body }) => {
  needCentral(user);
  const m = getMeeting(params.id);
  if (m.status === 'live') fail(409, 'The meeting is in session. Close it before deleting it.');
  const rec = meetingRecords(m);
  // a meeting with a record (votes, answers, draws, attendance) is deleted only when its title is typed to confirm
  if (rec.any && str(body.confirm, 200) !== m.title.trim()) fail(409, `This meeting has a record (${rec.text}). Type its title to confirm the deletion.`);
  store.del('meetings', m.id);
  changed(user, 'CENTRAL', 'Deleted meeting', `${m.title}${m.date ? ` (${m.date})` : ''} · ${m.agenda.length} agenda item${m.agenda.length === 1 ? '' : 's'}${rec.any ? ` · ${rec.text}` : ''}`);
  return { ok: true };
});
route('GET', '/api/meetings/:id/preview/:c', ({ user, params }) => {
  needCentral(user);
  if (!COUNTRIES[params.c]) fail(400, 'Choose a valid country.');
  return meetingView(getMeeting(params.id), user, params.c);
});

/* roll call */
route('POST', '/api/meetings/:id/checkin', ({ user, params, body }) => {
  if (!isCountry(user)) fail(403, 'Country Secretariat accounts confirm attendance for their country.');
  const m = getMeeting(params.id); needLive(m);
  if (!m.attendanceOpen) fail(409, 'The roll call is not open.');
  const delegate = str(body.delegate, 100); if (!delegate) fail(400, 'Enter the name of the representative attending.');
  const prev = m.attendance[user.country] || {};
  m.attendance[user.country] = { present: true, delegate, position: 'position' in body ? str(body.position, 80) : prev.position || '', at: Date.now(), by: user.id, markedBy: 'country' };
  saveMeeting(m);
  changed(user, user.country, 'Confirmed attendance', `${m.title} · ${delegate}`);
  return { ok: true };
});
route('POST', '/api/meetings/:id/attendance/:c', ({ user, params, body }) => {
  needCentral(user);
  const m = getMeeting(params.id), c = params.c;
  if (!COUNTRIES[c]) fail(400, 'Choose a valid country.');
  const old = m.attendance[c] || {};
  const present = 'present' in body ? !!body.present : !!old.present;
  m.attendance[c] = { ...old, present, delegate: 'delegate' in body ? str(body.delegate, 100) : old.delegate || '', position: 'position' in body ? str(body.position, 80) : old.position || '',
    at: present ? old.at || Date.now() : null, by: user.id, markedBy: present ? (old.present ? old.markedBy : 'central') : null };
  saveMeeting(m);
  changed(user, asOf(user, c), present ? 'Marked present' : 'Marked absent', `${m.title} · ${COUNTRIES[c]}`);
  return { ok: true };
});
/* Reset a meeting: it keeps its title, date, venue, settings and agenda, and goes back
   to "upcoming" with nothing recorded: no attendance, votes, decisions, registration
   answers, late changes or officials draws. The items that put a round or the officials
   to the members are removed (they are added again from the round). What the meeting
   already wrote to the registry (entries, skill statuses, recorded officials) stays. */
route('POST', '/api/meetings/:id/reset', ({ user, params, body }) => {
  needCentral(user);
  const m = getMeeting(params.id);
  if (m.status === 'live') fail(409, 'The meeting is in session. Close it before resetting it.');
  const rec = meetingRecords(m), fx = meetingEffects(m), text = [rec.text, fx.text].filter(Boolean).join('; '), clean = body.clean === true;
  if ((rec.any || fx.any) && str(body.confirm, 200) !== m.title.trim()) fail(409, `This meeting has a record (${text}). Type its title to confirm the reset.`);
  if (clean && str(body.confirm, 200) !== m.title.trim()) fail(409, 'Type the meeting title to confirm putting every skill back to Proposed and deleting every entry.');
  const st = getSettings(), fresh = { status: 'pending', openedAt: null, closedAt: null, decision: '', votes: {} };
  const before = m.agenda.length;
  m.agenda = m.agenda.filter((a) => !a.adoptionOf).map((a) => {
    const base = { id: a.id, title: a.title, description: a.description || '', choiceSet: a.choiceSet, labels: a.labels || null, remarksRule: a.remarksRule, ...fresh };
    if (a.kind === 'registration') return { ...base, kind: 'registration', ...newRound(st) };
    if (a.kind === 'officials') return { ...base, kind: 'officials', ...newOfficials(st), neutral: a.neutral !== false };
    return base;
  });
  Object.assign(m, { status: 'upcoming', attendance: {}, attendanceOpen: false, notice: '', settings: { ...m.settings, projector: 'auto' } }); delete m.trail;
  let files = [], wiped = '';
  db.exec('BEGIN');
  try {
    files = undoMeeting(m, user, fx);
    if (clean) { const c = cleanRegistry(user); files.push(...c.files); wiped = c.text; }
    refreshFresh(m); saveMeeting(m); db.exec('COMMIT');
  } catch (err) { db.exec('ROLLBACK'); throw err; }
  for (const f of files) fs.rmSync(path.join(UPLOAD_DIR, f), { force: true });
  const removed = before - m.agenda.length;
  changed(user, 'CENTRAL', 'Reset meeting', `${m.title} · ${m.agenda.length} agenda item${m.agenda.length === 1 ? '' : 's'} kept${removed ? `, ${removed} adoption item${removed === 1 ? '' : 's'} removed` : ''}${rec.any ? ` · cleared ${rec.text}` : ''}${fx.any ? ` · taken back from the registry: ${fx.text}` : ''}${clean ? ` · clean slate: all skills back to Proposed, every entry deleted${wiped ? ` (${wiped})` : ''}` : ''}`);
  return { ok: true, kept: m.agenda.length, removed, undone: fx.text, cleaned: clean ? wiped || 'nothing left' : '' };
});
/* Reset one registration round or skill officials item: its answers, late changes,
   draws and choices are cleared, its adoption item is removed, and what it wrote to
   the registry is taken back (entries, skill statuses, recorded officials). The rest
   of the meeting is kept. */
/* The clean slate a reset can add on request: every skill that is Official or TBD goes
   back to Proposed, the officials recorded on skills are removed, and every entry of
   every country is deleted with its files, so no country is taking part any more.
   Demo and Withdrawn skills keep their status. */
function registryState() {
  const entries = store.all('entries'), skills = store.all('skills');
  const n = { entries: entries.length, countries: new Set(entries.map((e) => e.country)).size,
    status: skills.filter((k) => ['Official', 'TBD'].includes(k.status)).length, officials: skills.filter((k) => k.officials).length };
  const parts = [n.entries && `${n.entries} entr${n.entries === 1 ? 'y' : 'ies'} of ${n.countries} countr${n.countries === 1 ? 'y' : 'ies'}`,
    n.status && `${n.status} skill${n.status === 1 ? '' : 's'} Official or TBD`, n.officials && `officials on ${n.officials} skill${n.officials === 1 ? '' : 's'}`].filter(Boolean);
  return { ...n, any: parts.length > 0, text: parts.join(', ') };
}
function cleanRegistry(user) {
  const now = Date.now(), files = [], before = registryState();
  for (const e of store.all('entries')) {
    for (const f of db.prepare("SELECT id FROM files WHERE scope = 'entry' AND target = ?").all(e.id)) { db.prepare('DELETE FROM files WHERE id = ?').run(f.id); files.push(f.id); }
    store.del('entries', e.id);
  }
  for (const sk of store.all('skills')) {
    const back = ['Official', 'TBD'].includes(sk.status);
    if (!back && !sk.officials) continue;
    const cur = { ...sk, updatedBy: user.id, updatedAt: now };
    if (back) cur.status = 'Proposed';
    delete cur.officials;
    store.put('skills', sk.id, cur);
  }
  return { files, text: before.text };
}
// A reset item's list of skills is built from the registry as it is once the reset
// has taken back what the meeting wrote (skill statuses above all), not before.
function refreshFresh(m, only) {
  const st = getSettings();
  for (const a of m.agenda) {
    if (only && a !== only) continue;
    if (a.kind === 'registration' && !hasAnswers(a) && !a.confirmed) Object.assign(a, newRound(st));
    if (a.kind === 'officials' && !(a.draws || []).length && !a.recorded) Object.assign(a, newOfficials(st), { neutral: a.neutral !== false });
  }
}
function itemRecords(m, it) {
  const ad = adoptionOf(m, it), votes = ad ? Object.keys(ad.votes || {}).length : 0;
  const parts = it.kind === 'registration'
    ? [hasAnswers(it) && 'answers', it.confirmed && 'entries created', (it.late || []).length && `${it.late.length} late change${it.late.length === 1 ? '' : 's'}`]
    : [(it.draws || []).length && `${it.draws.length} draw${it.draws.length === 1 ? '' : 's'}`, Object.values(it.posts || {}).some((p) => p.ce || p.dce) && 'Chief Expert and Deputy choices', it.recorded && 'recorded appointments'];
  parts.push(ad && 'the adoption item' + (votes ? ` with ${votes} vote${votes === 1 ? '' : 's'}` : ''));
  const list = parts.filter(Boolean);
  return { any: list.length > 0, text: list.join(', ') };
}
route('POST', '/api/meetings/:id/agenda/:item/reset', ({ user, params, body }) => {
  needCentral(user);
  const m = getMeeting(params.id), it = itemOf(m, params.item);
  if (it.kind !== 'registration' && it.kind !== 'officials') fail(400, 'Only a registration round or a skill officials item can be reset.');
  if (it.kind === 'registration') {
    const off = m.agenda.find((a) => a.kind === 'officials' && ((a.draws || []).length || a.recorded || Object.values(a.posts || {}).some((p) => p.jc || p.ce || p.dce)));
    if (off) fail(409, `The skill officials (item ${itemNo(m, off)}) were assigned from this round's results. Reset the skill officials first.`);
  }
  const rec = itemRecords(m, it), fx = meetingEffects(m, it), text = [rec.text, fx.text].filter(Boolean).join('; '), clean = body.clean === true;
  if ((rec.any || fx.any) && str(body.confirm, 200) !== it.title.trim()) fail(409, `This item has a record (${text}). Type its title to confirm the reset.`);
  if (clean && str(body.confirm, 200) !== it.title.trim()) fail(409, 'Type the item title to confirm putting every skill back to Proposed and deleting every entry.');
  const st = getSettings(), ad = adoptionOf(m, it);
  if (ad) m.agenda = m.agenda.filter((a) => a !== ad);
  const base = { id: it.id, title: it.title, description: it.description || '', choiceSet: 'none', labels: null, remarksRule: 'off', status: 'pending', openedAt: null, closedAt: null, decision: '', votes: {} };
  const fresh = it.kind === 'registration' ? { ...base, kind: 'registration', ...newRound(st) } : { ...base, kind: 'officials', ...newOfficials(st), neutral: it.neutral !== false };
  m.agenda[m.agenda.indexOf(it)] = fresh;
  if (m.settings && ['summary', 'officials'].includes(m.settings.projector)) m.settings = { ...m.settings, projector: 'auto' };
  let files = [];
  db.exec('BEGIN');
  let wiped = '';
  try {
    files = undoMeeting(m, user, fx);
    if (clean) { const c = cleanRegistry(user); files.push(...c.files); wiped = c.text; refreshFresh(m); } else refreshFresh(m, fresh);
    saveMeeting(m); db.exec('COMMIT');
  } catch (err) { db.exec('ROLLBACK'); throw err; }
  for (const f of files) fs.rmSync(path.join(UPLOAD_DIR, f), { force: true });
  changed(user, 'CENTRAL', it.kind === 'registration' ? 'Reset registration round' : 'Reset skill officials',
    `${m.title} · item ${itemNo(m, fresh)}: ${it.title}${rec.any ? ` · cleared ${rec.text}` : ''}${fx.any ? ` · taken back from the registry: ${fx.text}` : ''}${clean ? ` · clean slate: all skills back to Proposed, every entry deleted${wiped ? ` (${wiped})` : ''}` : ''}`);
  return { ok: true, undone: fx.text, cleared: rec.text, cleaned: clean ? wiped || 'nothing left' : '' };
});
route('POST', '/api/meetings/:id/attendance-reset', ({ user, params }) => {
  needCentral(user);
  const m = getMeeting(params.id);
  for (const c of Object.keys(m.attendance)) m.attendance[c] = { ...m.attendance[c], present: false, at: null, markedBy: null };
  saveMeeting(m);
  changed(user, 'CENTRAL', 'Reset attendance', m.title);
  return { ok: true };
});

/* agenda */
function itemFields(body, it) {
  const out = {};
  if ('title' in body) { out.title = str(body.title, 200); if (!out.title) fail(400, 'Enter the agenda item title.'); }
  if ('description' in body) out.description = str(body.description, 2000);
  const voted = it && Object.keys(it.votes || {}).length;
  if ('choiceSet' in body && CHOICE_SETS[body.choiceSet] && (!it || body.choiceSet !== it.choiceSet)) {
    if (voted) fail(409, 'Votes have been cast; the choices can no longer change.');
    out.choiceSet = body.choiceSet;
  }
  if ('labels' in body) {
    const l = cleanLabels(body.labels);
    if (voted && JSON.stringify(l) !== JSON.stringify(it.labels || null)) fail(409, 'Votes have been cast; the choices can no longer change.');
    out.labels = l;
  }
  if (REMARKS_RULES.includes(body.remarksRule)) out.remarksRule = body.remarksRule;
  return out;
}
// a new agenda item: a plain voting item, a registration round or a skill officials item
function makeItem(body) {
  const reg = body.kind === 'registration';
  return body.kind === 'officials'
    ? { id: newId(), kind: 'officials', labels: null, remarksRule: 'off', status: 'pending', openedAt: null, closedAt: null, decision: '', votes: {},
      ...itemFields({ title: str(body.title, 200) || 'Skill officials: Jury Chairpersons, Chief Experts and Deputies', description: body.description }, null), choiceSet: 'none', ...newOfficials(getSettings()) }
    : reg
    ? { id: newId(), kind: 'registration', title: 'Provisional registration round', description: '', choiceSet: 'none', labels: null, remarksRule: 'off', status: 'pending', openedAt: null, closedAt: null, decision: '', votes: {},
      ...itemFields({ title: str(body.title, 200) || 'Provisional registration round', description: body.description }, null), choiceSet: 'none', ...newRound(getSettings()) }
    : { id: newId(), title: '', description: '', choiceSet: 'approve', labels: null, remarksRule: 'optional', status: 'pending', openedAt: null, closedAt: null, decision: '', votes: {}, ...itemFields({ title: '', ...body }, null) };
}
/* Copy agenda items from another meeting. Each copy starts fresh: no votes, no
   decision, pending. A registration round or a skill officials item gets a new
   list of skills from today's settings. Items that put a round or the officials
   to the members are not copied: they are added again from the round itself. */
const copyable = (a) => !a.adoptionOf;
function copyAgenda(src, ids) {
  const pick = Array.isArray(ids) ? new Set(ids.map((x) => str(x, 40))) : null;
  const list = (src.agenda || []).filter((a) => copyable(a) && (!pick || pick.has(a.id)));
  if (pick && !list.length) fail(400, 'Choose at least one agenda item to copy.');
  return list.map((a) => makeItem(a.kind === 'registration' || a.kind === 'officials'
    ? { kind: a.kind, title: a.title, description: a.description || '' }
    : { title: a.title, description: a.description || '', choiceSet: a.choiceSet, labels: a.labels || null, remarksRule: a.remarksRule }));
}
route('POST', '/api/meetings/:id/agenda/copy', ({ user, params, body }) => {
  needCentral(user);
  const m = getMeeting(params.id), src = getMeeting(str(body.from, 40));
  if (src.id === m.id) fail(400, 'Choose another meeting to copy from.');
  const items = copyAgenda(src, body.items);
  if (!items.length) fail(409, `“${src.title}” has no agenda items to copy.`);
  m.agenda.push(...items); saveMeeting(m);
  changed(user, 'CENTRAL', 'Copied agenda items', `${m.title} · ${items.length} item${items.length === 1 ? '' : 's'} from ${src.title}`);
  return { ok: true, copied: items.length };
});
route('POST', '/api/meetings/:id/agenda', ({ user, params, body }) => {
  needCentral(user);
  const m = getMeeting(params.id), it = makeItem(body);
  m.agenda.push(it); saveMeeting(m);
  changed(user, 'CENTRAL', 'Added agenda item', `${m.title} · ${it.title}`);
  return { ok: true, id: it.id };
});
route('PUT', '/api/meetings/:id/agenda/:item', ({ user, params, body }) => {
  needCentral(user);
  const m = getMeeting(params.id), it = itemOf(m, params.item);
  const f = itemFields(body, it);
  if (it.kind === 'registration' || it.kind === 'officials') { delete f.choiceSet; delete f.labels; delete f.remarksRule; }
  Object.assign(it, f); saveMeeting(m);
  changed(user, 'CENTRAL', 'Edited agenda item', `${m.title} · item ${itemNo(m, it)}`);
  return { ok: true };
});
route('DELETE', '/api/meetings/:id/agenda/:item', ({ user, params }) => {
  needCentral(user);
  const m = getMeeting(params.id), it = itemOf(m, params.item);
  if (Object.keys(it.votes || {}).length) fail(409, 'Votes have been cast on this item, so it cannot be deleted.');
  if (it.kind === 'registration' && (hasAnswers(it) || it.confirmed)) fail(409, 'Countries have answered in this round, so it cannot be deleted.');
  if (it.kind === 'officials' && (it.recorded || (it.draws || []).length)) fail(409, 'A draw has been made for this item, so it stays in the record and cannot be deleted.');
  if (it.adoptionOf) { const r = m.agenda.find((a) => a.id === it.adoptionOf); if (r && r.confirmed) fail(409, 'The entries from this adoption were created, so it cannot be deleted.'); if (r && r.recorded) fail(409, 'The appointments from this adoption were recorded, so it cannot be deleted.'); if (r) { delete r.adoptionId; delete r.rule; } }
  m.agenda = m.agenda.filter((a) => a !== it); saveMeeting(m);
  changed(user, 'CENTRAL', 'Deleted agenda item', `${m.title} · ${it.title}`);
  return { ok: true };
});
route('POST', '/api/meetings/:id/agenda/:item/move', ({ user, params, body }) => {
  needCentral(user);
  const m = getMeeting(params.id), it = itemOf(m, params.item), i = m.agenda.indexOf(it), j = i + (body.dir === 'up' ? -1 : 1);
  if (j >= 0 && j < m.agenda.length) { [m.agenda[i], m.agenda[j]] = [m.agenda[j], m.agenda[i]]; saveMeeting(m); changed(user, 'CENTRAL', 'Reordered agenda', m.title); }
  return { ok: true };
});
route('POST', '/api/meetings/:id/agenda/:item/status', ({ user, params, body }) => {
  needCentral(user);
  const m = getMeeting(params.id), it = itemOf(m, params.item), s = body.status;
  if (!['pending', 'open', 'closed'].includes(s)) fail(400, 'Unknown status.');
  if (s === 'open') {
    needLive(m);
    for (const a of m.agenda) if (a !== it && a.status === 'open') closeItem(a);
    it.openedAt = Date.now(); it.closedAt = null;
  }
  if (s === 'closed') it.closedAt = Date.now();
  if (s === 'pending') { if (Object.keys(it.votes || {}).length || (it.kind === 'registration' && hasAnswers(it))) fail(409, it.kind === 'registration' ? 'Countries have answered in this round.' : 'Votes have been cast on this item.'); it.openedAt = null; it.closedAt = null; }
  if (it.kind === 'officials') {
    if (s === 'pending' && (it.draws || []).length) fail(409, 'A draw has been made for this item.');
    if (s === 'open' && (it.recorded || it.adoptionId)) fail(409, it.recorded ? 'The appointments are recorded.' : 'The list is with the members for adoption.');
    if (s !== 'open') it.current = null;
  }
  if (it.kind === 'registration') {
    if (it.confirmed && s !== 'closed') fail(409, 'This round is confirmed and can no longer change.');
    if (s !== 'open' && it.current) { const r = it.rounds[it.current]; if (r && r.status === 'open') { r.status = 'closed'; r.closedAt = Date.now(); } it.current = null; }
  }
  it.status = s; saveMeeting(m);
  const verb = s === 'open' ? (it.choiceSet === 'none' ? 'Started item' : 'Opened voting') : s === 'closed' ? (it.choiceSet === 'none' ? 'Finished item' : 'Closed voting') : 'Reset item';
  changed(user, 'CENTRAL', verb, `${m.title} · item ${itemNo(m, it)}`);
  return { ok: true };
});
route('POST', '/api/meetings/:id/agenda/:item/decision', ({ user, params, body }) => {
  needCentral(user);
  const m = getMeeting(params.id), it = itemOf(m, params.item);
  if (!MEETING_DECISIONS.includes(body.decision)) fail(400, 'Choose a decision.');
  it.decision = body.decision; saveMeeting(m);
  changed(user, 'CENTRAL', 'Recorded decision', `${m.title} · item ${itemNo(m, it)}: ${body.decision || 'cleared'}`);
  return { ok: true };
});
route('POST', '/api/meetings/:id/agenda/:item/vote', ({ user, params, body }) => {
  if (!isCountry(user)) fail(403, 'Votes are cast from Country Secretariat accounts.');
  const m = getMeeting(params.id); needLive(m);
  const it = itemOf(m, params.item), c = user.country;
  if (it.choiceSet === 'none') fail(409, 'This item is for information only.');
  if (it.status !== 'open') fail(409, 'Voting on this item is not open.');
  if (!(m.attendance[c] || {}).present) fail(409, 'Confirm attendance before voting.');
  if (!CHOICES.includes(body.choice)) fail(400, 'Choose one option.');
  it.votes = it.votes || {};
  const first = !it.votes[c];
  if (!first && !m.settings.allowChange) fail(409, 'Your vote is already recorded. Changes are not allowed in this meeting.');
  const remarks = it.remarksRule === 'off' ? '' : str(body.remarks, 1000);
  if (it.remarksRule === 'required_dissent' && body.choice !== 'yes' && !remarks) fail(400, 'Give a reason in the remarks.');
  it.votes[c] = { choice: body.choice, remarks, at: Date.now(), by: user.id };
  saveMeeting(m);
  changed(user, c, first ? 'Voted' : 'Changed vote', `${m.title} · item ${itemNo(m, it)}`);
  return { ok: true };
});

/* ============================================== PROVISIONAL REGISTRATION ROUND */
// An agenda item of kind 'registration'. The Chair calls each skill in turn,
// sector by sector and A to Z within a sector. Each present country answers
// Join (with 1 or 2 competitors for an individual skill, or 1 team for a team
// skill) or Not joining. When the Chair confirms the round, every answer
// becomes Provisional entries in one go. Countries that were absent register
// afterwards in the Entries tab while the Provisional stage is open.
const MAX_INDIVIDUAL = 2;
const ruleOf = (st) => ({ ...DEFAULT_SETTINGS.minParticipation, ...(st.minParticipation || {}) });
// competitors counted for the general rule: a team counts as its members, or as one, per the setting
const ruleCompetitors = (sk, entries, rule) => (sk.type === 'Team' && rule.teamAs !== 'team' ? entries * (Number(sk.teamSize) || 1) : entries);
const classify = (competitors, countries, rule) => (competitors >= rule.competitors && countries >= rule.countries ? 'Official' : 'TBD');
const hasAnswers = (it) => Object.values(it.rounds || {}).some((r) => Object.keys(r.answers || {}).length);
function roundQueue(st) {
  const sectors = sectorsOf(st), rank = (sk) => { const i = sectors.indexOf(sk.sector); return i < 0 ? sectors.length : i; };
  return store.all('skills')
    .filter((sk) => sk.status !== 'Withdrawn' && sk.open !== false && isHostCountry(sk.host, st))
    .sort((a, b) => rank(a) - rank(b) || a.name.localeCompare(b.name, 'en'))
    .map((sk) => sk.id);
}
function newRound(st) {
  const queue = roundQueue(st);
  return { queue, current: null, rounds: Object.fromEntries(queue.map((id) => [id, { status: 'pending', answers: {} }])), confirmed: null };
}
const roundResults = (it) => ({ round: it.id, queue: it.queue || [], rule: it.rule || ruleOf(getSettings()),
  answers: Object.fromEntries((it.queue || []).map((id) => [id, Object.fromEntries(Object.entries(((it.rounds || {})[id] || {}).answers || {}).map(([c, a]) => [c, { join: a.join, count: a.count }]))])) });
const adoptionOf = (m, it) => (it.adoptionId && m.agenda.find((a) => a.id === it.adoptionId)) || null;
function roundOf(it) { if (it.kind !== 'registration') fail(400, 'This agenda item is not a registration round.'); return it; }
const skillLabel = (id) => { const sk = store.get('skills', id); return sk ? `${sk.host} ${sk.name}` : id; };
function roundSummary(it) {
  // per skill: countries joining, competitors (team skill: teams × team size), entries to create,
  // and the classification under the general rule (the rule adopted with the round, else the current one)
  const out = {}, rule = it.rule || ruleOf(getSettings());
  for (const id of it.queue || []) {
    const sk = store.get('skills', id) || {}, r = (it.rounds || {})[id] || { answers: {} };
    const joined = Object.entries(r.answers || {}).filter(([, a]) => a.join);
    const entries = joined.reduce((t, [, a]) => t + a.count, 0);
    const counted = ruleCompetitors(sk, entries, rule);
    out[id] = { joining: joined.length, notJoining: Object.values(r.answers || {}).filter((a) => !a.join).length, entries,
      competitors: sk.type === 'Team' ? entries * (Number(sk.teamSize) || 1) : entries, counted, class: classify(counted, joined.length, rule) };
  }
  return out;
}

route('POST', '/api/meetings/:id/agenda/:item/round', ({ user, params, body }) => {
  needCentral(user);
  const m = getMeeting(params.id), it = roundOf(itemOf(m, params.item)), act = body.action;
  if (it.confirmed) fail(409, 'This round is confirmed and its entries were created. It can no longer change.');
  if (adoptionOf(m, it)) fail(409, 'The results have been put to the members for adoption. Delete the adoption item (possible while no one has voted) to change the round.');
  const close = (id) => { const r = it.rounds[id]; if (r && r.status === 'open') { r.status = 'closed'; r.closedAt = Date.now(); } };
  const open = (id) => {
    needLive(m);
    if (!it.rounds[id]) fail(404, 'That skill is not in this round.');
    if (it.status !== 'open') { for (const a of m.agenda) if (a !== it && a.status === 'open') closeItem(a); it.status = 'open'; it.openedAt = it.openedAt || Date.now(); it.closedAt = null; }
    if (it.current && it.current !== id) close(it.current);
    Object.assign(it.rounds[id], { status: 'open', openedAt: Date.now(), closedAt: null });
    it.current = id;
  };
  let what;
  if (act === 'refresh') {
    if (hasAnswers(it)) fail(409, 'Countries have answered, so the list of skills can no longer be rebuilt.');
    Object.assign(it, newRound(getSettings())); what = 'Rebuilt registration round';
  } else if (act === 'open') { open(str(body.skillId, 80)); what = `Called skill ${skillLabel(it.current)}`; }
  else if (act === 'close') {
    if (!it.current) fail(409, 'No skill is open.');
    close(it.current); what = `Closed skill ${skillLabel(it.current)}`; it.current = null;
  } else if (act === 'next') {
    const from = it.current ? it.queue.indexOf(it.current) : -1;
    if (it.current) close(it.current);
    const next = it.queue.slice(from + 1).find((id) => it.rounds[id].status === 'pending') || it.queue.find((id) => it.rounds[id].status === 'pending');
    if (next) { open(next); what = `Called skill ${skillLabel(next)}`; } else { it.current = null; what = 'Finished calling skills'; }
  } else fail(400, 'Unknown action.');
  saveMeeting(m);
  changed(user, 'CENTRAL', what, `${m.title} · item ${itemNo(m, it)}`);
  return { ok: true, current: it.current };
});

route('POST', '/api/meetings/:id/agenda/:item/answer', ({ user, params, body }) => {
  const m = getMeeting(params.id); needLive(m);
  const it = roundOf(itemOf(m, params.item));
  const c = isCentral(user) ? str(body.country, 4) : isCountry(user) ? user.country : fail(403, 'Answers come from Country Secretariat accounts.');
  if (!COUNTRIES[c]) fail(400, 'Choose a valid country.');
  if (it.confirmed) fail(409, 'This round is already confirmed.');
  if (it.status !== 'open') fail(409, 'The registration round is not open.');
  const skillId = str(body.skillId, 80), r = it.rounds[skillId];
  if (!r) fail(404, 'That skill is not in this round.');
  if (r.status !== 'open' || it.current !== skillId) fail(409, 'The Chair has moved on from this skill. Register for it in the Entries tab, or ask the Chair to reopen it.');
  if (!(m.attendance[c] || {}).present) fail(409, isCentral(user) ? `${COUNTRIES[c]} is not marked present.` : 'Confirm attendance before answering.');
  const sk = store.get('skills', skillId); if (!sk) fail(404, 'Skill not found.');
  const join = body.join === true;
  let count = 0;
  if (join) {
    if (sk.type === 'Team') {
      if (body.count !== undefined && Number(body.count) !== 1) fail(400, 'A country can send only 1 team in a team skill.');
      count = 1;
    } else {
      count = Number(body.count);
      if (!Number.isInteger(count) || count < 1 || count > MAX_INDIVIDUAL) fail(400, `Choose 1 or ${MAX_INDIVIDUAL} competitors.`);
    }
  }
  const first = !r.answers[c];
  if (!first && !m.settings.allowChange) fail(409, 'Your answer is already recorded. Changes are not allowed in this meeting.');
  r.answers[c] = { join, count, at: Date.now(), by: user.id, ...(isCentral(user) ? { byCentral: true } : {}) };
  saveMeeting(m);
  const what = join ? (sk.type === 'Team' ? '1 team' : `${count} competitor${count === 1 ? '' : 's'}`) : 'not joining';
  changed(user, asOf(user, c), first ? 'Answered registration' : 'Changed registration answer', `${m.title} · ${sk.host} ${sk.name}: ${what}`);
  return { ok: true };
});

// Once every skill has been called, the Chair puts the results to the members:
// a normal voting item placed after the round. Entries are created only after
// the Committee records the decision Approved on it.
route('POST', '/api/meetings/:id/agenda/:item/adoption', ({ user, params, body }) => {
  needCentral(user);
  const m = getMeeting(params.id), it = roundOf(itemOf(m, params.item));
  if (it.confirmed) fail(409, 'This round is already confirmed.');
  if (adoptionOf(m, it)) fail(409, 'The results are already on the agenda for adoption.');
  if (it.current) fail(409, 'Close the skill in hand first.');
  const left = (it.queue || []).filter((id) => it.rounds[id].status !== 'closed').length;
  if (left) fail(409, `${left} skill${left === 1 ? ' has' : 's have'} not been called yet. Call every skill before putting the results to the members.`);
  if (!hasAnswers(it)) fail(409, 'No country has answered yet.');
  it.rule = ruleOf(getSettings());
  const sum = roundSummary(it), entries = Object.values(sum).reduce((t, x) => t + x.entries, 0), competitors = Object.values(sum).reduce((t, x) => t + x.competitors, 0);
  const countries = new Set(Object.values(it.rounds).flatMap((r) => Object.entries(r.answers || {}).filter(([, a]) => a.join).map(([c]) => c))).size;
  const nameOfSkill = (id) => (store.get('skills', id) || {}).name || id;
  const official = it.queue.filter((id) => sum[id].class === 'Official').map(nameOfSkill), tbd = it.queue.filter((id) => sum[id].class === 'TBD').map(nameOfSkill);
  const ruleText = `at least ${it.rule.competitors} competitors from at least ${it.rule.countries} countries${it.rule.teamAs === 'team' ? ', a team counting as one' : ''}`;
  const ad = { id: newId(), title: str(body.title, 200) || 'Adoption of the Provisional registration results',
    description: `Proposal: adopt the results of the Provisional registration round as Provisional entries: ${competitors} competitors in ${entries} entr${entries === 1 ? 'y' : 'ies'} from ${countries} countr${countries === 1 ? 'y' : 'ies'}, across ${it.queue.length} skills; and, under the minimum participation rule (${ruleText}), to confirm ${official.length} Official Skill${official.length === 1 ? '' : 's'} and ${tbd.length} skill${tbd.length === 1 ? '' : 's'} TBD${tbd.length ? ` (${tbd.join(', ')})` : ''}. The summary by skill and by country is shown with this item.`.slice(0, 2000),
    choiceSet: 'approve', labels: { yes: 'Adopt', abstain: 'Abstain', no: 'Do not adopt' }, remarksRule: 'optional', status: 'pending', openedAt: null, closedAt: null, decision: '', votes: {}, adoptionOf: it.id };
  m.agenda.splice(m.agenda.indexOf(it) + 1, 0, ad);
  it.adoptionId = ad.id;
  if (it.status === 'open') closeItem(it);
  saveMeeting(m);
  changed(user, 'CENTRAL', 'Put registration results to the members', `${m.title} · item ${itemNo(m, ad)}`);
  return { ok: true, id: ad.id };
});

route('POST', '/api/meetings/:id/agenda/:item/confirm', ({ user, params }) => {
  needCentral(user);
  const m = getMeeting(params.id), it = roundOf(itemOf(m, params.item));
  if (it.confirmed) fail(409, 'This round is already confirmed.');
  if (it.current) fail(409, 'Close the skill in hand first.');
  if (!hasAnswers(it)) fail(409, 'No country has answered yet.');
  const ad = adoptionOf(m, it);
  if (!ad) fail(409, 'Put the results to the members for adoption first.');
  if (ad.status !== 'closed' || ad.decision !== 'approved') fail(409, `The members have not adopted the results yet. Close voting on item ${itemNo(m, ad)} and record the decision Approved.`);
  const all = store.all('entries'), now = Date.now(), tag = `Registered at ${m.title}`;
  let created = 0, upgraded = 0; const review = [];
  db.exec('BEGIN');
  try {
    for (const skillId of it.queue) {
      const sk = store.get('skills', skillId); if (!sk) continue;
      for (const [c, a] of Object.entries((it.rounds[skillId] || {}).answers || {})) {
        const mine = all.filter((e) => e.skillId === skillId && e.country === c && decisionOf(e) !== 'Withdrawn').sort((x, y) => (x.createdAt || 0) - (y.createdAt || 0));
        const want = a.join ? a.count : 0;
        // earlier entries (e.g. from the Interest stage) are moved to Provisional first
        for (const e of mine.slice(0, want)) {
          if (STAGES.indexOf(e.stage || 'Interest') < STAGES.indexOf('Provisional')) { trailEntry(it, e.id, e); store.put('entries', e.id, { ...e, stage: 'Provisional', updatedBy: user.id, updatedAt: now }); upgraded++; }
        }
        for (let k = mine.length; k < want; k++) {
          const eid = newId(); trailEntry(it, eid, null);
          store.put('entries', eid, { skillId, country: c, competitors: '', expert: '', notes: tag, stage: 'Provisional', decision: 'Pending',
            source: { meeting: m.id, item: it.id }, createdBy: user.id, createdAt: now, updatedBy: user.id, updatedAt: now });
          created++;
        }
        if (mine.length > want) review.push(`${c} ${sk.name}: ${mine.length} earlier entr${mine.length === 1 ? 'y' : 'ies'}, answered ${a.join ? want : 'not joining'}`);
      }
    }
    // apply the adopted classification; Demo Skill and Withdrawn are left as they are
    const sum = roundSummary(it), statuses = {};
    for (const skillId of it.queue) {
      const sk = store.get('skills', skillId); if (!sk || !['Proposed', 'Official', 'TBD'].includes(sk.status || 'Proposed')) continue;
      const to = sum[skillId].class;
      if ((sk.status || 'Proposed') !== to) { trailSkill(it, sk, 'status'); store.put('skills', skillId, { ...sk, status: to, updatedBy: user.id, updatedAt: now }); statuses[skillId] = to; }
    }
    it.confirmed = { at: now, by: user.id, created, upgraded, review, adoption: ad.id, statuses };
    it.status = 'closed'; it.closedAt = now;
    saveMeeting(m);
    db.exec('COMMIT');
  } catch (err) { db.exec('ROLLBACK'); throw err; }
  const st2 = Object.values(it.confirmed.statuses), nOff = st2.filter((x) => x === 'Official').length, nTbd = st2.length - nOff;
  changed(user, 'CENTRAL', 'Confirmed registration round', `${m.title} · ${st2.length ? `skills set to Official ${nOff}, TBD ${nTbd} · ` : ''}${created} new Provisional entr${created === 1 ? 'y' : 'ies'}${upgraded ? `, ${upgraded} moved to Provisional` : ''}${review.length ? ` · to review: ${review.join('; ')}` : ''}`);
  return { ok: true, created, upgraded, review, statuses: it.confirmed.statuses };
});

/* ================================================================== LATE CHANGES
   After a round is confirmed, a country can still ask, in the meeting, to join a
   skill (or change how many competitors it sends) or to withdraw from it. The
   Chair reviews each request: agreeing applies it at once (no members' vote), so
   the country's Provisional entries in that skill are created or withdrawn to
   match and the skill is classified again (Official or TBD) under the rule
   adopted with the round; declining sets it aside. The Central Secretariat can
   also record a change for a country, which applies at once. The original
   answers stay as they were adopted. */
const lateOf = (it) => (it.late = it.late || []);
// a skill's answers with every applied late change laid over the round's answers, in order
function effAnswers(it, skillId, extra) {
  const out = { ...(((it.rounds || {})[skillId] || {}).answers || {}) };
  for (const x of [...(it.late || []).filter((y) => y.status === 'applied'), ...(extra || [])]) if (x.skillId === skillId) out[x.country] = { join: x.join, count: x.count };
  return out;
}
/* The round as it stands now: the adopted answers with every applied late change
   laid over them, for the console, the projector and the countries' screens. A
   changed answer carries late: { id, adopted } (adopted = the round's own answer,
   or null). A change that brings a country back to its adopted answer shows the
   adopted answer. The adopted record itself (it.rounds) is never rewritten. */
function effRound(it) {
  const applied = (it.late || []).filter((x) => x.status === 'applied');
  if (!it.confirmed || !applied.length) return it;
  const rounds = { ...it.rounds };
  for (const x of applied.sort((p, q) => (p.appliedAt || 0) - (q.appliedAt || 0))) {
    const r = rounds[x.skillId] || { status: 'closed', answers: {} }, orig = ((it.rounds[x.skillId] || {}).answers || {})[x.country] || null;
    const answers = { ...(r.answers || {}) }, same = orig ? (orig.join ? orig.count : 0) === (x.join ? x.count : 0) : false;
    if (same) answers[x.country] = orig;
    else answers[x.country] = { join: x.join, count: x.join ? x.count : 0, at: x.appliedAt, late: { id: x.id, adopted: orig ? { join: orig.join, count: orig.count } : null } };
    rounds[x.skillId] = { ...r, answers };
  }
  return { ...it, rounds, lateApplied: applied.length };
}
function skillClass(it, skillId, answers) {
  const sk = store.get('skills', skillId) || {}, rule = it.rule || ruleOf(getSettings());
  const joined = Object.entries(answers).filter(([, a]) => a.join), entries = joined.reduce((t, [, a]) => t + a.count, 0);
  const counted = ruleCompetitors(sk, entries, rule);
  return { countries: joined.length, entries, competitors: sk.type === 'Team' ? entries * (Number(sk.teamSize) || 1) : entries, counted, class: classify(counted, joined.length, rule) };
}
// what a change does to its skill, counting the changes already applied
function lateEffect(it, x) {
  const before = skillClass(it, x.skillId, effAnswers(it, x.skillId));
  const after = skillClass(it, x.skillId, effAnswers(it, x.skillId, [x]));
  const sk = store.get('skills', x.skillId) || {}, o = sk.officials || {};
  const post = x.join ? '' : o.jc === x.country ? 'Jury Chairperson' : o.ce === x.country ? 'Chief Expert' : o.dce === x.country ? 'Deputy Chief Expert' : '';
  return { before, after, officials: post };
}
const lateText = (sk, x) => (!x ? 'no answer' : !x.join ? 'not joining' : (sk || {}).type === 'Team' ? '1 team' : `${x.count} competitor${x.count === 1 ? '' : 's'}`);
const lateView = (it) => (it.late || []).map((x) => ({ ...x, effect: x.result || lateEffect(it, x) }));
function confirmedRound(m, id) {
  const it = roundOf(itemOf(m, id));
  if (!it.confirmed) fail(409, 'Late changes are possible once the round is confirmed. Until then, reopen the skill in the round.');
  return it;
}
// apply one change: create or withdraw the country's Provisional entries in the skill, then classify the skill again
function applyLate(m, it, x, user) {
  const now = Date.now(), tag = `Late change at ${m.title}`;
  let created = 0, withdrawn = 0, status = '';
  db.exec('BEGIN');
  try {
    const mine = store.all('entries').filter((e) => e.skillId === x.skillId && e.country === x.country && decisionOf(e) !== 'Withdrawn').sort((p, q) => (p.createdAt || 0) - (q.createdAt || 0));
    const want = x.join ? x.count : 0;
    for (const e of mine.slice(0, want)) if (STAGES.indexOf(e.stage || 'Interest') < STAGES.indexOf('Provisional')) { trailEntry(it, e.id, e); store.put('entries', e.id, { ...e, stage: 'Provisional', updatedBy: user.id, updatedAt: now }); }
    for (let k = mine.length; k < want; k++) {
      const eid = newId(); trailEntry(it, eid, null);
      store.put('entries', eid, { skillId: x.skillId, country: x.country, competitors: '', expert: '', notes: tag, stage: 'Provisional', decision: 'Pending',
        source: { meeting: m.id, item: it.id, late: x.id }, createdBy: user.id, createdAt: now, updatedBy: user.id, updatedAt: now });
      created++;
    }
    // fewer places than before: the most recent entries are withdrawn first
    for (const e of mine.slice(want).reverse()) { trailEntry(it, e.id, e); store.put('entries', e.id, { ...e, decision: 'Withdrawn', notes: [e.notes, tag].filter(Boolean).join(' · '), updatedBy: user.id, updatedAt: now }); withdrawn++; }
    x.result = lateEffect(it, x); x.status = 'applied'; x.appliedAt = now; x.decidedAt = now; x.decidedBy = user.id;
    const sk = store.get('skills', x.skillId);
    if (sk && ['Proposed', 'Official', 'TBD'].includes(sk.status || 'Proposed')) {
      const to = skillClass(it, x.skillId, effAnswers(it, x.skillId)).class;
      if ((sk.status || 'Proposed') !== to) { trailSkill(it, sk, 'status'); store.put('skills', x.skillId, { ...sk, status: to, updatedBy: user.id, updatedAt: now }); status = to; }
    }
    x.applied = { created, withdrawn, status };
    saveMeeting(m);
    db.exec('COMMIT');
  } catch (err) { db.exec('ROLLBACK'); throw err; }
  return { created, withdrawn, status };
}
const appliedText = (r) => `${r.created} entr${r.created === 1 ? 'y' : 'ies'} created, ${r.withdrawn} withdrawn${r.status ? ` · skill now ${r.status}` : ''}`;

route('POST', '/api/meetings/:id/agenda/:item/late', ({ user, params, body }) => {
  const m = getMeeting(params.id), it = confirmedRound(m, params.item), act = body.action, late = lateOf(it);
  const find = () => late.find((x) => x.id === str(body.id, 40)) || fail(404, 'That late change was not found.');
  if (act === 'request') {
    needLive(m);
    const c = isCentral(user) ? str(body.country, 4) : isCountry(user) ? user.country : fail(403, 'Requests come from Country Secretariat accounts.');
    if (!COUNTRIES[c]) fail(400, 'Choose a valid country.');
    if (!(m.attendance[c] || {}).present) fail(409, isCentral(user) ? `${COUNTRIES[c]} is not marked present.` : 'Confirm attendance before asking for a late change.');
    const skillId = str(body.skillId, 80), sk = store.get('skills', skillId);
    if (!sk || !(it.queue || []).includes(skillId)) fail(404, 'That skill is not in this round.');
    if (sk.status === 'Withdrawn') fail(409, 'This skill has been withdrawn.');
    const join = body.join === true;
    let count = 0;
    if (join) {
      if (sk.type === 'Team') count = 1;
      else { count = Number(body.count); if (!Number.isInteger(count) || count < 1 || count > MAX_INDIVIDUAL) fail(400, `Choose 1 or ${MAX_INDIVIDUAL} competitors.`); }
    }
    const cur = effAnswers(it, skillId)[c] || null;
    if ((cur ? cur.join && cur.count : 0) === count) fail(409, `${COUNTRIES[c]} already has ${lateText(sk, cur || { join: false })} in ${sk.name}.`);
    const open = late.find((x) => x.country === c && x.skillId === skillId && x.status === 'requested');
    const x = { id: open ? open.id : newId(), country: c, skillId, join, count, before: cur ? { join: cur.join, count: cur.count } : null, reason: str(body.reason, 300),
      status: 'requested', at: Date.now(), by: user.id, ...(isCentral(user) ? { byCentral: true } : {}) };
    if (open) late[late.indexOf(open)] = x; else late.push(x);
    const label = `${sk.host} ${sk.name}: ${lateText(sk, cur)} → ${lateText(sk, x)}`;
    if (isCentral(user)) {
      const r = applyLate(m, it, x, user);
      changed(user, asOf(user, c), 'Recorded and applied late change', `${m.title} · item ${itemNo(m, it)} · ${label} · ${appliedText(r)}`);
      return { ok: true, applied: r };
    }
    saveMeeting(m);
    changed(user, asOf(user, c), 'Requested late change', `${m.title} · item ${itemNo(m, it)} · ${label}`);
    return { ok: true };
  }
  const x = find();
  if (act === 'cancel') {
    if (!isCentral(user) && !(isCountry(user) && user.country === x.country)) fail(403, 'Not your request.');
    if (x.status !== 'requested') fail(409, 'The Chair has already decided this request.');
    late.splice(late.indexOf(x), 1);
    saveMeeting(m);
    changed(user, asOf(user, x.country), 'Withdrew late change request', `${m.title} · item ${itemNo(m, it)} · ${skillLabel(x.skillId)}`);
    return { ok: true };
  }
  needCentral(user);
  if (act === 'agree') {
    if (x.status !== 'requested') fail(409, 'Only a pending request can be agreed.');
    const sk = store.get('skills', x.skillId) || {}, cur = effAnswers(it, x.skillId)[x.country] || null;
    if (sk.status === 'Withdrawn') fail(409, 'This skill has been withdrawn.');
    if ((cur ? cur.join && cur.count : 0) === (x.join ? x.count : 0)) fail(409, `${COUNTRIES[x.country]} already has ${lateText(sk, cur || { join: false })} in ${sk.name}. Decline the request.`);
    x.before = cur ? { join: cur.join, count: cur.count } : null;
    const r = applyLate(m, it, x, user);
    changed(user, 'CENTRAL', 'Agreed and applied late change', `${m.title} · item ${itemNo(m, it)} · ${COUNTRIES[x.country]} · ${skillLabel(x.skillId)} · ${appliedText(r)}`);
    return { ok: true, applied: r };
  }
  if (act === 'decline') {
    if (x.status !== 'requested') fail(409, 'Only a pending request can be declined.');
    x.status = 'declined'; x.decidedAt = Date.now(); x.decidedBy = user.id; x.note = str(body.note, 300);
  } else if (act === 'reopen') {
    if (x.status !== 'declined') fail(409, 'Only a declined request can be reopened.');
    if (late.some((y) => y !== x && y.country === x.country && y.skillId === x.skillId && y.status === 'requested')) fail(409, 'There is a newer request for this country and skill.');
    x.status = 'requested'; delete x.decidedAt; delete x.decidedBy;
  } else fail(400, 'Unknown action.');
  saveMeeting(m);
  changed(user, 'CENTRAL', `${act === 'decline' ? 'Declined' : 'Reopened'} late change`, `${m.title} · item ${itemNo(m, it)} · ${COUNTRIES[x.country]} · ${skillLabel(x.skillId)}`);
  return { ok: true };
});

/* ================================================================== SKILL OFFICIALS
   An agenda item of kind 'officials'. For each Official Skill the meeting assigns,
   by consensus, a Jury Chairperson, a Chief Expert and a Deputy Chief Expert.
   - Jury Chairperson: drawn per country among all member countries, whether or not
     their Technical Delegate is registered yet; the country's Technical Delegate
     chairs the jury and the name follows once registered. The system draws them
     so that every country chairs the same number of juries (shares differ
     by at most one, counting juries chaired from earlier draws). Where the equal
     shares allow, the chair is not from a country taking part in the skill or hosting
     it (the "neutral chair" rule, which the Chair can switch off). The Chair may then
     change any of them before confirming.
   - Chief Expert and Deputy: chosen together from the countries taking part in the
     skill (active entries). They are never the same country.
   Nothing is written to the skills until the Chair records the appointments. */
const OFFICIAL_ACTIVE = (e) => !['Withdrawn', 'Reserve'].includes(decisionOf(e));
const tdName = (c) => { const d = store.all('delegates').find((x) => x.country === c && x.role === 'td'); return d ? d.name : ''; };
function officialsQueue(st) {
  const sectors = sectorsOf(st), rank = (sk) => { const i = sectors.indexOf(sk.sector); return i < 0 ? sectors.length : i; };
  return store.all('skills').filter((sk) => sk.status === 'Official')
    .sort((a, b) => rank(a) - rank(b) || a.name.localeCompare(b.name, 'en')).map((sk) => sk.id);
}
function newOfficials(st) {
  const queue = officialsQueue(st);
  return { queue, neutral: true, current: null, draws: [], jcConfirmed: null, recorded: null,
    posts: Object.fromEntries(queue.map((id) => [id, { jc: '', jcBy: '', ce: '', dce: '', agreed: false }])) };
}
/* Until something is assigned in it, a skill officials item follows the registry: its
   list is always the skills that are Official now. So a round that is confirmed, changed
   or reset after the item was added (or reset) never leaves a stale list behind. */
const officialsAssigned = (it) => !!((it.draws || []).length || it.jcConfirmed || it.recorded || it.adoptionId || Object.values(it.posts || {}).some((p) => p.jc || p.ce || p.dce));
function liveOfficials(it) {
  if (officialsAssigned(it)) return it;
  const queue = officialsQueue(getSettings());
  if (queue.length === (it.queue || []).length && queue.every((id, i) => it.queue[i] === id)) return it;
  return { ...it, ...newOfficials(getSettings()), neutral: it.neutral !== false, current: null };
}
function officialsOf(it) { if (it.kind !== 'officials') fail(400, 'This agenda item is not for skill officials.'); return it; }
// everything the screens need to show the posts: who can chair, who takes part, names
function officialsInfo(it) {
  const entries = store.all('entries').filter(OFFICIAL_ACTIVE), dels = store.all('delegates').filter((d) => d.role === 'td');
  const td = {}; for (const d of dels) if (!td[d.country]) td[d.country] = d.name;
  const participants = {}, experts = {}, hosts = {};
  for (const id of it.queue || []) {
    const sk = store.get('skills', id) || {}, mine = entries.filter((e) => e.skillId === id);
    participants[id] = [...new Set(mine.map((e) => e.country))].filter((c) => COUNTRIES[c]).sort();
    experts[id] = {}; for (const e of mine) if (e.expert && !experts[id][e.country]) experts[id][e.country] = e.expert;
    hosts[id] = sk.host || '';
  }
  // the draw is per country: every member country takes part, named or not
  return { eligible: memberCodes(), td, unnamed: memberCodes().filter((c) => !td[c]), participants, experts, hosts, prior: priorChairs(it) };
}
// juries already chaired from appointments recorded outside this item: carried into the equal share
function priorChairs(it) {
  const prior = {}, mine = new Set(it.queue || []);
  for (const sk of store.all('skills')) if (!mine.has(sk.id) && sk.officials && sk.officials.jc) prior[sk.officials.jc] = (prior[sk.officials.jc] || 0) + 1;
  return prior;
}
// deterministic random numbers from the draw code, so a draw can be checked by re-running it
function drawRandom(code) {
  let n = 0, buf = Buffer.alloc(0), pos = 0;
  return () => { if (pos + 4 > buf.length) { buf = crypto.createHash('sha256').update(`${code}:${n++}`).digest(); pos = 0; } const v = buf.readUInt32BE(pos); pos += 4; return v / 4294967296; };
}
const drawShuffle = (arr, rnd) => { const a = [...arr]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
// The draw. Inputs are stored with the result, so anyone can re-run it.
// 1. shares: each post goes to the country with the fewest juries so far (earlier ones included), ties in a random order;
// 2. matching: shares are matched to skills so that as many skills as possible get a neutral chair;
// 3. any skill left gets a remaining share and is marked as not neutral.
// The equal shares always come first; neutrality is the best the shares allow.
function drawChairs({ code, skills, countries, prior, neutral, blocked }) {
  const rnd = drawRandom(code), ok = (s, c) => !neutral || !(blocked[s] || []).includes(c);
  // shares: each post goes to the country with the fewest juries so far, ties in the given order
  const sharesFor = (order) => { const count = Object.fromEntries(countries.map((c) => [c, prior[c] || 0])), o = [...order], slots = [];
    for (let k = 0; k < skills.length; k++) { let best = o[0]; for (const c of o) if (count[c] < count[best]) best = c; count[best]++; slots.push(best); o.push(o.splice(o.indexOf(best), 1)[0]); }
    return slots; };
  // matching: as many skills as possible get a neutral chair from these shares
  const matchFor = (slots) => {
    const slotOf = {}, skillOf = new Array(slots.length).fill(null), skillOrder = drawShuffle(skills, rnd), slotOrder = drawShuffle(slots.map((_, i) => i), rnd);
    const tryAssign = (s, seen) => { for (const i of slotOrder) { if (seen.has(i) || !ok(s, slots[i])) continue; seen.add(i);
      if (skillOf[i] === null || tryAssign(skillOf[i], seen)) { skillOf[i] = s; slotOf[s] = i; return true; } } return false; };
    let n = 0; for (const s of skillOrder) if (tryAssign(s, new Set())) n++;
    const free = slotOrder.filter((i) => skillOf[i] === null), result = {}, notNeutral = [];
    for (const s of skillOrder) { if (slotOf[s] === undefined) { const i = free.shift(); skillOf[i] = s; slotOf[s] = i; if (neutral) notNeutral.push(s); } result[s] = slots[slotOf[s]]; }
    return { n, result, notNeutral: skills.filter((s) => notNeutral.includes(s)) };
  };
  // Equal shares can often be given in more than one way (which countries chair one more jury).
  // Try up to 200 tie orders from the code and keep the first that gives the most neutral chairs.
  let best = null;
  for (let t = 0; t < (neutral ? 200 : 1); t++) {
    const m = matchFor(sharesFor(drawShuffle(countries, rnd)));
    if (!best || m.n > best.n) best = m;
    if (best.n === skills.length) break;
  }
  return { result: best.result, notNeutral: best.notNeutral };
}
// what the members adopt: every skill with its three officials, and the names shown with them
const officialsResults = (it) => ({ kind: 'officials', item: it.id, queue: it.queue || [], info: officialsInfo(it),
  posts: Object.fromEntries((it.queue || []).map((id) => { const p = it.posts[id] || {}; return [id, { jc: p.jc, jcBy: p.jcBy, ce: p.ce, dce: p.dce }]; })) });
const isNeutral = (info, id, c) => !!c && !(info.participants[id] || []).includes(c) && info.hosts[id] !== c;

route('POST', '/api/meetings/:id/agenda/:item/officials', ({ user, params, body }) => {
  needCentral(user);
  const m = getMeeting(params.id), it = officialsOf(itemOf(m, params.item)), act = str(body.action, 20);
  { const live = liveOfficials(it); if (live !== it) Object.assign(it, { queue: live.queue, posts: live.posts, current: null }); }
  if (it.recorded) fail(409, 'The appointments are recorded. They can no longer change here.');
  const skillName = (id) => (store.get('skills', id) || {}).name || id;
  const needSkill = (id) => { if (!it.posts[id]) fail(404, 'That skill is not in this item.'); return it.posts[id]; };
  const info = officialsInfo(it), ad = adoptionOf(m, it);
  if (ad && !['verify', 'record'].includes(act)) fail(409, 'The list has been put to the members for adoption. Delete the adoption item (possible while no one has voted) to change it.');
  let what = '', ret = {};
  if (act === 'refresh') {
    if (it.draws.length || Object.values(it.posts).some((p) => p.jc || p.ce || p.dce)) fail(409, 'Posts have been assigned, so the list of skills cannot be rebuilt.');
    Object.assign(it, newOfficials(getSettings()), { neutral: it.neutral }); what = `Rebuilt the list of skills (${it.queue.length})`;
  } else if (act === 'neutral') {
    if (it.jcConfirmed) fail(409, 'The Jury Chairpersons are confirmed. Reopen them to change the rule.');
    it.neutral = !!body.on; what = `Neutral chair rule ${it.neutral ? 'on' : 'off'}`;
  } else if (act === 'draw') {
    if (it.jcConfirmed) fail(409, 'The Jury Chairpersons are confirmed. Reopen them to draw again.');
    if (it.status !== 'open') fail(409, 'Start this agenda item first, so the draw happens in the meeting.');
    if (!it.queue.length) fail(409, 'There are no Official Skills to assign.');
    const reason = str(body.reason, 300);
    if (it.draws.length && !reason) fail(400, 'Give the reason for drawing again.');
    const inputs = { code: crypto.randomBytes(32).toString('hex'), skills: [...it.queue], countries: info.eligible, prior: info.prior, neutral: !!it.neutral,
      blocked: Object.fromEntries(it.queue.map((id) => [id, [...new Set([...(info.participants[id] || []), info.hosts[id]].filter(Boolean))]])) };
    const out = drawChairs(inputs);
    it.draws.push({ ...inputs, ...out, at: Date.now(), by: user.id, reason });
    for (const id of it.queue) Object.assign(it.posts[id], { jc: out.result[id], jcBy: 'draw' });
    what = `Draw ${it.draws.length} of Jury Chairpersons (code ${inputs.code.slice(0, 16)}…)${reason ? `: ${reason}` : ''}${out.notNeutral.length ? ` · not neutral: ${out.notNeutral.map(skillName).join(', ')}` : ''}`;
  } else if (act === 'verify') {
    const d = it.draws[it.draws.length - 1]; if (!d) fail(409, 'There is no draw to check.');
    const again = drawChairs(d);
    return { ok: true, match: it.queue.every((id) => !d.result[id] || again.result[id] === d.result[id]), code: d.code };
  } else if (act === 'set-jc') {
    if (it.jcConfirmed) fail(409, 'The Jury Chairpersons are confirmed. Reopen them to change one.');
    const id = str(body.skillId, 80), p = needSkill(id), c = str(body.country, 4);
    if (!info.eligible.includes(c)) fail(400, 'Choose a member country.');
    p.jc = c; p.jcBy = 'chair'; what = `Jury Chairperson for ${skillName(id)}: ${c} (agreed in the meeting)`;
  } else if (act === 'confirm-jc') {
    const missing = it.queue.filter((id) => !it.posts[id].jc);
    if (missing.length) fail(409, `Assign a Jury Chairperson for ${missing.map(skillName).join(', ')} first.`);
    it.jcConfirmed = { at: Date.now(), by: user.id }; what = 'Confirmed the Jury Chairpersons';
  } else if (act === 'reopen-jc') {
    it.jcConfirmed = null; what = 'Reopened the Jury Chairpersons';
  } else if (act === 'call') {
    const id = str(body.skillId, 80); needSkill(id);
    if (it.status !== 'open') fail(409, 'Start this agenda item first.');
    it.current = id; what = `Chief Expert and Deputy: ${skillName(id)}`;
  } else if (act === 'set-ce') {
    const id = str(body.skillId, 80), p = needSkill(id), part = info.participants[id] || [];
    if (p.agreed) fail(409, 'These posts are agreed. Reopen the skill to change them.');
    for (const k of ['ce', 'dce']) if (body[k] !== undefined) {
      const c = str(body[k], 4);
      if (c && !part.includes(c)) fail(400, `${COUNTRIES[c] || c} does not take part in ${skillName(id)}.`);
      p[k] = c;
    }
    if (p.ce && p.ce === p.dce) fail(400, 'The Chief Expert and the Deputy Chief Expert must be from different countries.');
    what = `${skillName(id)}: Chief Expert ${p.ce || '–'}, Deputy ${p.dce || '–'}`;
  } else if (act === 'agree') {
    const id = str(body.skillId, 80), p = needSkill(id), part = info.participants[id] || [];
    if (!p.ce) fail(400, 'Choose the Chief Expert first.');
    if (!p.dce && part.length > 1) fail(400, 'Choose the Deputy Chief Expert first.');
    if (p.ce === p.dce) fail(400, 'The Chief Expert and the Deputy Chief Expert must be from different countries.');
    p.agreed = true; what = `Agreed: ${skillName(id)}, Chief Expert ${p.ce}, Deputy ${p.dce || 'none'}`;
    const from = it.queue.indexOf(id), next = it.queue.slice(from + 1).find((x) => !it.posts[x].agreed) || it.queue.find((x) => !it.posts[x].agreed) || null;
    it.current = body.next === false ? id : next; ret = { next };
  } else if (act === 'unagree') {
    const id = str(body.skillId, 80), p = needSkill(id); p.agreed = false; it.current = id; what = `Reopened ${skillName(id)}`;
  } else if (act === 'adopt') {
    if (!it.jcConfirmed) fail(409, 'Confirm the Jury Chairpersons first.');
    const left = it.queue.filter((id) => !it.posts[id].agreed);
    if (left.length) fail(409, `Agree the Chief Expert and Deputy for ${left.map(skillName).join(', ')} first.`);
    const n = {}; for (const id of it.queue) n[it.posts[id].jc] = (n[it.posts[id].jc] || 0) + 1;
    const counts = Object.values(n), changedJc = it.queue.filter((id) => it.posts[id].jcBy === 'chair').length;
    const adItem = { id: newId(), title: str(body.title, 200) || 'Adoption of the skill officials',
      description: `Proposal: adopt the Jury Chairperson, the Chief Expert and the Deputy Chief Expert of ${it.queue.length} Official Skill${it.queue.length === 1 ? '' : 's'}, as listed with this item. The Jury Chairpersons were drawn among the Technical Delegates of ${info.eligible.length} countries (each chairs ${Math.min(...counts)}${Math.max(...counts) !== Math.min(...counts) ? `–${Math.max(...counts)}` : ''} jur${Math.max(...counts) === 1 ? 'y' : 'ies'})${changedJc ? `, ${changedJc} changed by agreement in the meeting` : ''}${it.draws.length ? `; draw code ${it.draws[it.draws.length - 1].code.slice(0, 16)}…` : ''}. The Chief Experts and Deputies were agreed skill by skill among the participating countries.`.slice(0, 2000),
      choiceSet: 'approve', labels: { yes: 'Adopt', abstain: 'Abstain', no: 'Do not adopt' }, remarksRule: 'optional', status: 'pending', openedAt: null, closedAt: null, decision: '', votes: {}, adoptionOf: it.id };
    m.agenda.splice(m.agenda.indexOf(it) + 1, 0, adItem);
    it.adoptionId = adItem.id; it.current = null;
    if (it.status === 'open') closeItem(it);
    what = `Put the list to the members for adoption (item ${itemNo(m, adItem)})`; ret = { id: adItem.id };
  } else if (act === 'record') {
    if (!it.jcConfirmed) fail(409, 'Confirm the Jury Chairpersons first.');
    const left = it.queue.filter((id) => !it.posts[id].agreed);
    if (left.length) fail(409, `Agree the Chief Expert and Deputy for ${left.map(skillName).join(', ')} first.`);
    if (!ad) fail(409, 'Put the list to the members for adoption first.');
    if (ad.status !== 'closed' || ad.decision !== 'approved') fail(409, `The members have not adopted the list yet. Close voting on item ${itemNo(m, ad)} and record the decision Approved.`);
    const now = Date.now();
    db.exec('BEGIN');
    try {
      for (const id of it.queue) {
        const sk = store.get('skills', id); if (!sk) continue; const p = it.posts[id];
        trailSkill(it, sk, 'officials');
        store.put('skills', id, { ...sk, officials: { jc: p.jc, ce: p.ce, dce: p.dce, meeting: m.id, item: it.id, at: now }, updatedBy: user.id, updatedAt: now });
      }
      it.recorded = { at: now, by: user.id, adoption: ad.id }; it.current = null; it.status = 'closed'; it.closedAt = it.closedAt || now;
      saveMeeting(m);
      db.exec('COMMIT');
    } catch (err) { db.exec('ROLLBACK'); throw err; }
    changed(user, 'CENTRAL', 'Recorded skill officials', `${m.title} · ${it.queue.length} skills`);
    return { ok: true };
  } else fail(400, 'Unknown action.');
  saveMeeting(m);
  changed(user, 'CENTRAL', 'Skill officials', `${m.title} · ${what}`);
  return { ok: true, ...ret };
});

/* =============================================================== BRANDING */
// Event logo shown at the top left of every page and on the sign-in page.
const LOGO_TYPES = { 'image/png': (b) => b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])),
  'image/jpeg': (b) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff,
  'image/webp': (b) => b.subarray(0, 4).toString('latin1') === 'RIFF' && b.subarray(8, 12).toString('latin1') === 'WEBP' };
const DEFAULT_LOGO = path.join(CFG.publicDir, 'logo-white.png');
route('GET', '/api/branding/logo', ({ req, res }) => {
  const b = getSettings().branding || {};
  const custom = b.logoId && fs.existsSync(path.join(UPLOAD_DIR, b.logoId));
  const etag = `"${custom ? b.logoId : 'default'}"`;
  const headers = { 'Cache-Control': 'no-cache', ETag: etag, 'Content-Security-Policy': "sandbox; default-src 'none'" };
  if (req.headers['if-none-match'] === etag) { res.writeHead(304, headers); res.end(); return undefined; }
  const file = custom ? path.join(UPLOAD_DIR, b.logoId) : DEFAULT_LOGO;
  res.writeHead(200, { ...headers, 'Content-Type': custom ? b.mime : 'image/png', 'Content-Length': fs.statSync(file).size });
  fs.createReadStream(file).pipe(res);
  return undefined;
}, { auth: 'none' });
route('POST', '/api/branding/logo', async ({ req, user, query }) => {
  if (!isCentral(user)) fail(403, 'Only the Central Secretariat changes the event logo.');
  const mime = String(req.headers['content-type'] || '').split(';')[0].trim().toLowerCase();
  if (!LOGO_TYPES[mime]) fail(415, 'Upload the logo as PNG, JPG or WEBP. PNG with a transparent background works best.');
  const buf = await readBody(req, 2 * 1024 * 1024);
  if (!buf.length) fail(400, 'The file is empty.');
  if (!LOGO_TYPES[mime](buf)) fail(415, "This file isn't a valid PNG, JPG or WEBP image.");
  const id = 'logo-' + crypto.randomBytes(12).toString('hex');
  fs.writeFileSync(path.join(UPLOAD_DIR, id), buf);
  const st = getSettings(), old = (st.branding || {}).logoId;
  putSettings({ ...st, branding: { logoId: id, mime, name: str(query.get('name'), 150) || 'logo', size: buf.length, by: user.id, at: Date.now() } });
  if (old) fs.rmSync(path.join(UPLOAD_DIR, old), { force: true });
  changed(user, 'CENTRAL', 'Changed event logo', str(query.get('name'), 150));
  return { ok: true, id };
}, { raw: true });
/* Country flags, shown on the meeting projector and attendance cards. PNG, JPG,
   WEBP or SVG; served with a sandbox CSP so an SVG can never run script. */
const FLAG_TYPES = { ...LOGO_TYPES, 'image/svg+xml': (b) => /^\s*(<\?xml[^>]*>\s*)?(<!--[\s\S]*?-->\s*)*(<!DOCTYPE svg[^>]*>\s*)?<svg[\s>]/i.test(b.subarray(0, 2048).toString('utf8')) && !/<script|\son\w+\s*=|javascript:/i.test(b.toString('utf8')) };
route('GET', '/api/flags/:c', ({ req, res, params }) => {
  const f = (getSettings().flags || {})[params.c];
  if (!f || !fs.existsSync(path.join(UPLOAD_DIR, f.id))) fail(404, 'No flag.');
  const etag = `"${f.id}"`, headers = { 'Cache-Control': 'no-cache', ETag: etag, 'Content-Security-Policy': "sandbox; default-src 'none'; style-src 'unsafe-inline'", 'X-Content-Type-Options': 'nosniff' };
  if (req.headers['if-none-match'] === etag) { res.writeHead(304, headers); res.end(); return undefined; }
  const file = path.join(UPLOAD_DIR, f.id);
  res.writeHead(200, { ...headers, 'Content-Type': f.mime, 'Content-Length': fs.statSync(file).size });
  fs.createReadStream(file).pipe(res);
  return undefined;
}, { auth: 'none' });
route('POST', '/api/flags/:c', async ({ req, user, params }) => {
  if (!isCentral(user)) fail(403, 'Only the Central Secretariat changes country flags.');
  const c = params.c; if (!COUNTRIES[c]) fail(404, 'Unknown country.');
  const mime = String(req.headers['content-type'] || '').split(';')[0].trim().toLowerCase();
  if (!FLAG_TYPES[mime]) fail(415, 'Upload the flag as SVG, PNG, JPG or WEBP.');
  const buf = await readBody(req, 1024 * 1024);
  if (!buf.length) fail(400, 'The file is empty.');
  if (!FLAG_TYPES[mime](buf)) fail(415, mime === 'image/svg+xml' ? 'This SVG is not accepted. Use a plain SVG without scripts, or a PNG.' : "This file isn't a valid image.");
  const id = `flag-${c.toLowerCase()}-` + crypto.randomBytes(8).toString('hex');
  fs.writeFileSync(path.join(UPLOAD_DIR, id), buf);
  const st = getSettings(), flags = { ...(st.flags || {}) }, old = flags[c];
  flags[c] = { id, mime, size: buf.length, by: user.id, at: Date.now() };
  putSettings({ ...st, flags });
  if (old) fs.rmSync(path.join(UPLOAD_DIR, old.id), { force: true });
  changed(user, asOf(user, c), 'Changed country flag', COUNTRIES[c]);
  return { ok: true, id };
}, { raw: true });
route('DELETE', '/api/flags/:c', ({ user, params }) => {
  if (!isCentral(user)) fail(403, 'Only the Central Secretariat changes country flags.');
  const c = params.c, st = getSettings(), flags = { ...(st.flags || {}) }, old = flags[c];
  if (!old) fail(404, 'No flag to remove.');
  delete flags[c]; putSettings({ ...st, flags });
  fs.rmSync(path.join(UPLOAD_DIR, old.id), { force: true });
  changed(user, asOf(user, c), 'Removed country flag', COUNTRIES[c]);
  return { ok: true };
});
route('DELETE', '/api/branding/logo', ({ user }) => {
  if (!isCentral(user)) fail(403, 'Only the Central Secretariat changes the event logo.');
  const st = getSettings(), old = (st.branding || {}).logoId;
  putSettings({ ...st, branding: {} });
  if (old) fs.rmSync(path.join(UPLOAD_DIR, old), { force: true });
  changed(user, 'CENTRAL', 'Restored default event logo', '');
  return { ok: true };
});

/* ================================================================== FILES */
function fileTargetCheck(user, scope, target, st) {
  if (scope === 'skill') { const sk = store.get('skills', target); if (!sk) fail(404, 'Skill not found.'); if (!canEditSkill(user, sk, st)) fail(403, "You can only add documents to your own country's skills."); return sk.name; }
  if (scope === 'host') { if (!isCentral(user) && !(isCountry(user) && user.country === target && isHostCountry(target, st))) fail(403, 'You can only add your own host documents.'); return COUNTRIES[target] || target; }
  if (scope === 'entry') { const e = store.get('entries', target); if (!e) fail(404, 'Entry not found.'); if (!canEditEntry(user, e)) fail(403, "You can only add documents to your own country's entries."); return COUNTRIES[e.country]; }
  fail(400, 'Unknown document type.');
}
route('POST', '/api/files', async ({ req, user, query }) => {
  const st = getSettings(), scope = str(query.get('scope'), 10), target = str(query.get('target'), 80);
  const label = fileTargetCheck(user, scope, target, st);
  const mime = String(req.headers['content-type'] || '').split(';')[0].trim().toLowerCase();
  if (!UPLOAD_TYPES[mime]) fail(415, 'This file type is not accepted. Upload PDF, PNG, JPG, WEBP, CSV, TXT, MD or JSON.');
  const len = Number(req.headers['content-length'] || 0);
  if (len > CFG.maxUpload) fail(413, 'The file is over 20 MB.');
  const buf = await readBody(req, CFG.maxUpload);
  if (!buf.length) fail(400, 'The file is empty.');
  const id = crypto.randomBytes(16).toString('hex');
  fs.writeFileSync(path.join(UPLOAD_DIR, id), buf);
  const name = str(query.get('name'), 150) || `document.${UPLOAD_TYPES[mime]}`;
  db.prepare('INSERT INTO files (id, scope, target, name, kind, mime, size, by, at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)')
    .run(id, scope, target, name, str(query.get('kind'), 60), mime, buf.length, user.id, Date.now());
  changed(user, asOf(user, scope === 'host' ? target : ''), 'Uploaded document', `${label}: ${name}`);
  return { ok: true, id };
}, { raw: true });
route('GET', '/api/files/:id', ({ user, res, params }) => {
  const f = db.prepare('SELECT * FROM files WHERE id = ?').get(params.id); if (!f) fail(404, 'File not found.');
  if (f.scope === 'entry') {
    const e = store.get('entries', f.target); const sk = e && store.get('skills', e.skillId);
    if (!e || !canSeeEntry(user, e, sk)) fail(404, 'File not found.');
  }
  const p = path.join(UPLOAD_DIR, f.id); if (!fs.existsSync(p)) fail(404, 'File not found.');
  const disp = INLINE_TYPES.has(f.mime) ? 'inline' : 'attachment';
  res.writeHead(200, {
    'Content-Type': f.mime, 'Content-Length': f.size, 'Cache-Control': 'private, max-age=300',
    'Content-Disposition': `${disp}; filename*=UTF-8''${encodeURIComponent(f.name)}`,
    'Content-Security-Policy': "sandbox; default-src 'none'; img-src 'self'; style-src 'unsafe-inline'", 'X-Content-Type-Options': 'nosniff',
  });
  fs.createReadStream(p).pipe(res);
  return undefined;
}, { auth: 'any' });
route('DELETE', '/api/files/:id', ({ user, params }) => {
  const st = getSettings(); const f = db.prepare('SELECT * FROM files WHERE id = ?').get(params.id); if (!f) fail(404, 'File not found.');
  const label = fileTargetCheck(user, f.scope, f.target, st);
  db.prepare('DELETE FROM files WHERE id = ?').run(f.id);
  fs.rmSync(path.join(UPLOAD_DIR, f.id), { force: true });
  changed(user, asOf(user, f.scope === 'host' ? f.target : ''), 'Removed document', `${label}: ${f.name}`);
  return { ok: true };
});

/* ================================================================= EXPORT */
function csv(rows) {
  const cell = (v) => { let s = String(v ?? ''); if (/^[=+\-@\t\r]/.test(s)) s = "'" + s; return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
  return '﻿' + rows.map((r) => r.map(cell).join(',')).join('\r\n');
}
route('GET', '/api/export/:kind', ({ user, res, params }) => {
  if (!isCentral(user)) fail(403, 'Only the Central Secretariat can export.');
  const st = getSettings(); let rows;
  if (params.kind === 'entries.csv') {
    const sk = new Map(store.all('skills').map((s) => [s.id, s]));
    rows = [['Host', 'Skill', 'Skill status', 'Country', 'Competitor(s)', 'Expert', 'Stage', 'Decision', 'Notes', 'Updated']];
    for (const e of store.all('entries')) { const s = sk.get(e.skillId) || {}; rows.push([s.host, s.name, s.status || 'Proposed', COUNTRIES[e.country], e.competitors, e.expert, e.stage, decisionOf(e), e.notes, new Date(e.updatedAt || 0).toISOString()]); }
  } else if (params.kind === 'delegates.csv') {
    rows = [['Country', 'Role', 'Name', 'Position and organisation', 'Email', 'Phone', 'Notes']];
    for (const d of store.all('delegates')) rows.push([COUNTRIES[d.country], (st.roles.find((r) => r.id === d.role) || {}).name || d.role, d.name, d.position, d.email, d.phone, d.notes]);
  } else if (params.kind === 'skills.csv') {
    rows = [['Host', 'Skill', 'Type', 'Status', 'City', 'Venue', 'C1', 'C3', 'Workstations', 'Minimum', 'Maximum', 'Technical lead', 'Workshop manager']];
    for (const s of store.all('skills')) rows.push([s.host, s.name, s.type, s.status || 'Proposed', s.city, s.venue, s.c1, s.c3, s.workstations, s.min, s.max, s.techLead, s.workshopManager]);
  } else if (/^meeting-[\w-]+\.csv$/.test(params.kind)) {
    const m = getMeeting(params.kind.slice(8, -4));
    const dec = { approved: 'Approved', not_approved: 'Not approved', deferred: 'Deferred', noted: 'Noted' };
    const names = new Map(db.prepare('SELECT id, name FROM users').all().map((r) => [r.id, r.name]));
    rows = [['Meeting', 'Item', 'Agenda item', 'Status', 'Decision', 'Country', 'Attendance', 'Representative', 'Position', 'Vote', 'Remarks', 'Cast by', 'Voted at']];
    m.agenda.forEach((a, i) => {
      if (a.kind === 'officials') {
        a = liveOfficials(a);
        const inf = officialsInfo(a), last = (a.draws || [])[a.draws.length - 1];
        for (const d of a.draws || []) rows.push([m.title, i + 1, `${a.title}: draw of Jury Chairpersons`, a.status, d.reason ? `Redraw: ${d.reason}` : 'Draw', '', '', '', '', `Code ${d.code}`, `${d.neutral ? 'Neutral chair rule on' : 'Neutral chair rule off'}${d.notNeutral.length ? ` · not neutral: ${d.notNeutral.map((x) => (store.get('skills', x) || {}).name || x).join(', ')}` : ''}`, names.get(d.by) || '', new Date(d.at).toISOString()]);
        for (const id of a.queue || []) {
          const sk = store.get('skills', id) || { name: id }, p = a.posts[id] || {};
          const who = (c, k) => (c ? `${COUNTRIES[c]}${k === 'jc' ? (inf.td[c] ? ` (${inf.td[c]})` : '') : (inf.experts[id] || {})[c] ? ` (${inf.experts[id][c]})` : ''}` : '');
          rows.push([m.title, i + 1, `${a.title}: ${sk.sector || 'No sector'} · ${sk.host || ''} ${sk.name}`, p.agreed ? 'Agreed' : 'Open', a.recorded ? 'Recorded' : '', '', '', '', '',
            `Jury Chairperson: ${who(p.jc, 'jc') || '–'}${p.jcBy === 'chair' ? ' [changed in the meeting]' : last ? ' [draw]' : ''}`, `Chief Expert: ${who(p.ce) || '–'} · Deputy: ${who(p.dce) || '–'}`, '', '']);
        }
        return;
      }
      if (a.kind === 'registration') {
        const eff = effRound(a); // the answers as they stand, with applied late changes
        for (const id of a.queue || []) {
          const sk = store.get('skills', id) || { name: id }, r = (eff.rounds || {})[id] || { answers: {} };
          for (const c of memberCodes()) {
            const v = (r.answers || {})[c], at = m.attendance[c] || {};
            const say = (x) => (!x ? 'No answer' : !x.join ? 'Not joining' : sk.type === 'Team' ? 'Join: 1 team' : `Join: ${x.count} competitor${x.count === 1 ? '' : 's'}`);
            const ans = v && v.late ? `${say(v)} (late change; adopted: ${say(v.late.adopted)})` : say(v);
            rows.push([m.title, i + 1, `${a.title}: ${sk.sector || 'No sector'} · ${sk.host || ''} ${sk.name}`, r.status, a.confirmed ? 'Entries created' : '', COUNTRIES[c], at.present ? 'Present' : 'Absent', at.delegate || '', at.position || '',
              ans, '', v ? names.get(v.by) || '' : '', v ? new Date(v.at).toISOString() : '']);
          }
        }
        for (const x of a.late || []) {
          const sk = store.get('skills', x.skillId) || { name: x.skillId }, at = m.attendance[x.country] || {};
          rows.push([m.title, i + 1, `${a.title}: late change · ${sk.host || ''} ${sk.name}`, x.status, x.status === 'applied' ? 'Applied' : '', COUNTRIES[x.country], at.present ? 'Present' : 'Absent', at.delegate || '', at.position || '',
            `${lateText(sk, x.before)} → ${lateText(sk, x)}`, x.reason || '', names.get(x.by) || '', new Date(x.at).toISOString()]);
        }
        return;
      }
      const o = optionsOf(a);
      for (const c of memberCodes()) {
        const v = (a.votes || {})[c], at = m.attendance[c] || {};
        rows.push([m.title, i + 1, a.title, a.status, dec[a.decision] || '', COUNTRIES[c], at.present ? 'Present' : 'Absent', at.delegate || '', at.position || '',
          a.choiceSet === 'none' ? 'n/a' : v ? o[v.choice] : 'No vote', v ? v.remarks : '', v ? names.get(v.by) || '' : '', v ? new Date(v.at).toISOString() : '']);
      }
    });
  } else fail(404, 'Unknown export.');
  res.writeHead(200, { 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': `attachment; filename="ws-asean-2027-${params.kind}"`, 'Cache-Control': 'no-store' });
  res.end(csv(rows));
  return undefined;
});

/* ================================================================= SERVER */
const STATIC_TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.ico': 'image/x-icon', '.webmanifest': 'application/manifest+json' };
const CSP = "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; font-src 'none'; img-src 'self' data:; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'; object-src 'none'";
function serveStatic(req, res, pathname) {
  let rel = pathname === '/' ? '/index.html' : pathname;
  const p = path.normalize(path.join(CFG.publicDir, rel));
  if (!p.startsWith(CFG.publicDir + path.sep) || !fs.existsSync(p) || !fs.statSync(p).isFile()) {
    if (req.method === 'GET' && !path.extname(pathname)) rel = '/index.html'; else { res.writeHead(404, { 'Content-Type': 'text/plain' }); res.end('Not found'); return; }
  }
  const file = path.normalize(path.join(CFG.publicDir, rel));
  const ext = path.extname(file);
  res.writeHead(200, {
    'Content-Type': STATIC_TYPES[ext] || 'application/octet-stream',
    'Cache-Control': ext === '.html' ? 'no-cache' : 'public, max-age=300',
    ...(ext === '.html' ? { 'Content-Security-Policy': CSP } : {}),
  });
  if (req.method === 'HEAD') return res.end();
  fs.createReadStream(file).pipe(res);
}

const server = http.createServer(async (req, res) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'same-origin');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  if (CFG.cookieSecure) res.setHeader('Strict-Transport-Security', 'max-age=31536000');
  const url = new URL(req.url, 'http://localhost');
  try {
    if (url.pathname === '/healthz') { res.writeHead(200, { 'Content-Type': 'text/plain' }); res.end('ok'); return; }
    if (!url.pathname.startsWith('/api/')) {
      if (req.method !== 'GET' && req.method !== 'HEAD') fail(405, 'Method not allowed.');
      return serveStatic(req, res, url.pathname);
    }
    const r = routes.find((x) => x.method === req.method && x.re.test(url.pathname));
    if (!r) fail(404, 'Not found.');
    if (req.method !== 'GET' && req.headers['x-requested-with'] !== 'fetch') fail(403, 'Request blocked.');
    const params = {}; const m = url.pathname.match(r.re); r.keys.forEach((k, i) => (params[k] = decodeURIComponent(m[i + 1])));
    const user = sessionUser(req);
    if (r.auth !== 'none' && !user) fail(401, 'Please sign in.');
    if (r.auth === 'active' && !isActive(user)) fail(403, 'Your account is waiting for approval by the Central Secretariat.');
    let body = {};
    if (!r.raw && req.method !== 'GET') {
      const buf = await readBody(req, 1024 * 1024);
      if (buf.length) { try { body = JSON.parse(buf.toString('utf8')); } catch { fail(400, 'Invalid request.'); } }
      if (!body || typeof body !== 'object') body = {};
    }
    const result = await r.handler({ req, res, user, params, query: url.searchParams, body });
    if (result !== undefined && !res.headersSent) send(res, 200, result);
  } catch (e) {
    if (res.headersSent) { res.end(); return; }
    if (e instanceof HttpError) send(res, e.status, { error: e.message });
    else { console.error(e); send(res, 500, { error: 'Something went wrong on the server. Try again.' }); }
  }
});

/* ------------------------------------------------------------------- boot */
function bootstrap() {
  if (!db.prepare('SELECT 1 FROM kv WHERE key = ?').get('settings')) putSettings(DEFAULT_SETTINGS);
  if (db.prepare('SELECT COUNT(*) AS n FROM skills').get().n === 0) {
    const now = Date.now();
    for (const [host, name, team, sector] of SEED_SKILLS) {
      store.put('skills', `${host.toLowerCase()}-${slug(name)}`, { host, name, type: team ? 'Team' : 'Individual', teamSize: team || '', sector: DEFAULT_SECTORS[sector], status: 'Proposed', open: true,
        city: '', venue: '', c1: '', c3: '', workstations: '', min: '', max: '', infra: '', consumables: '', techLead: '', workshopManager: '', gaps: '', notes: '', createdAt: now, updatedAt: now });
    }
    console.log(`Seeded ${SEED_SKILLS.length} proposed skills.`);
  }
  if (db.prepare('SELECT COUNT(*) AS n FROM meetings').get().n === 0) {
    const id = newId();
    store.put('meetings', id, { title: '1st Organizing Committee Meeting', date: '', venue: '', status: 'upcoming', notice: '', attendanceOpen: false,
      settings: { ...MEETING_DEFAULTS }, attendance: {}, agenda: [], createdAt: Date.now(), updatedAt: Date.now() });
    console.log('Created the 1st Organizing Committee Meeting (no agenda yet).');
  }
  const centrals = db.prepare("SELECT COUNT(*) AS n FROM users WHERE role = 'central' AND status = 'active'").get().n;
  if (!centrals) {
    const email = str(process.env.ADMIN_EMAIL, 160).toLowerCase(), pw = String(process.env.ADMIN_PASSWORD || '');
    if (emailOk(email) && pw.length >= 10) {
      const existing = db.prepare('SELECT id FROM users WHERE email = ?').get(email);
      if (existing) db.prepare("UPDATE users SET role = 'central', country = NULL, status = 'active', pass = ? WHERE id = ?").run(hashPassword(pw), existing.id);
      else db.prepare('INSERT INTO users (id, email, name, pass, role, country, status, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
        .run(newId(), email, str(process.env.ADMIN_NAME, 100) || 'Central Secretariat', hashPassword(pw), 'central', null, 'active', Date.now());
      console.log(`Central Secretariat account ready: ${email}`);
    } else {
      console.warn('No Central Secretariat account yet. Set ADMIN_EMAIL and ADMIN_PASSWORD (10+ characters) and restart.');
    }
  }
}
bootstrap();
server.listen(CFG.port, CFG.host, () => console.log(`WorldSkills ASEAN 2027 registry listening on port ${server.address().port}`));
for (const sig of ['SIGINT', 'SIGTERM']) process.on(sig, () => { server.close(); db.close(); process.exit(0); });
