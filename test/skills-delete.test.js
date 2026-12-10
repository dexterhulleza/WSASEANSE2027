'use strict';
// End-to-end checks of the skill deletion rules (withdrawn skills and former hosts). Run with: npm test
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

let proc, base, dataDir;

before(async () => {
  dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ws27-skdel-'));
  proc = spawn(process.execPath, ['--disable-warning=ExperimentalWarning', path.join(__dirname, '..', 'server.js')], {
    env: { ...process.env, PORT: '0', HOST: '127.0.0.1', DATA_DIR: dataDir, COOKIE_SECURE: 'false', ADMIN_EMAIL: 'central@example.org', ADMIN_PASSWORD: 'central-pass-123' },
    stdio: ['ignore', 'pipe', 'inherit'],
  });
  base = await new Promise((resolve, reject) => {
    let out = '';
    proc.stdout.on('data', (c) => { out += c; const m = out.match(/listening on port (\d+)/); if (m) resolve(`http://127.0.0.1:${m[1]}`); });
    proc.on('exit', (code) => reject(new Error('server exited ' + code)));
  });
});
after(() => { proc.kill(); fs.rmSync(dataDir, { recursive: true, force: true }); });

function client() {
  let cookie = '';
  return async function call(method, url, body, raw) {
    const headers = { 'X-Requested-With': 'fetch' };
    if (cookie) headers.Cookie = cookie;
    let payload;
    if (raw) { payload = raw.body; headers['Content-Type'] = raw.type; }
    else if (body !== undefined) { payload = JSON.stringify(body); headers['Content-Type'] = 'application/json'; }
    const res = await fetch(base + url, { method, headers, body: payload });
    const sc = res.headers.get('set-cookie'); if (sc) cookie = sc.split(';')[0];
    const text = await res.text(); let data; try { data = JSON.parse(text); } catch { data = text; }
    return { status: res.status, data };
  };
}


const central = client(), ph = client(), sg = client(), vn = client();
const state = async () => (await central('GET', '/api/state')).data;
const skill = (name, extra = {}) => ({ name, type: 'Individual', city: '', venue: '', c1: '', c3: '', workstations: '', min: '', max: '', ...extra });
let st, phA, phB, sgA, sgB, entry, fileId, sgCount;

test('setup: hosts PH and SG, skills, an entry with a document', async () => {
  assert.equal((await central('POST', '/api/auth/login', { email: 'central@example.org', password: 'central-pass-123' })).status, 200);
  for (const [who, email, country] of [[ph, 'ph@example.org', 'PH'], [sg, 'sg@example.org', 'SG'], [vn, 'vn@example.org', 'VN']]) {
    const r = await central('POST', '/api/users', { name: email, email, role: 'country', country });
    assert.equal((await who('POST', '/api/auth/login', { email, password: r.data.password })).status, 200);
  }
  st = (await state()).settings;
  const registration = { Interest: { open: '', close: '' }, Provisional: { open: '2000-01-01', close: '2099-12-31' }, Definitive: { open: '', close: '' } };
  assert.equal((await central('PUT', '/api/settings', { ...st, hostCountries: ['PH', 'SG'], registration })).status, 200);
  st = (await state()).settings;
  phA = (await ph('POST', '/api/skills', skill('PH skill A'))).data.id;
  phB = (await ph('POST', '/api/skills', skill('PH skill B'))).data.id;
  sgA = (await sg('POST', '/api/skills', skill('SG skill A'))).data.id;
  sgB = (await sg('POST', '/api/skills', skill('SG skill B'))).data.id;
  entry = (await vn('POST', '/api/entries', { skillId: phB })).data.id;
  assert.ok(entry);
  const up = await vn('POST', `/api/files?scope=entry&target=${entry}&kind=Note&name=n.txt`, undefined, { body: 'signed', type: 'text/plain' });
  assert.equal(up.status, 200); fileId = up.data.id;
  assert.equal(fs.readdirSync(path.join(dataDir, 'uploads')).includes(fileId), true);
});

test('an active skill nobody entered: its host deletes it from the Host desk, not another country', async () => {
  const sk = (await state()).skills.find((s) => s.id === phA);
  assert.equal(sk.status || 'Proposed', 'Proposed'); assert.equal(sk.entered, false); assert.equal(sk.inMeeting, '');
  assert.equal((await sg('DELETE', `/api/skills/${phA}`)).status, 403);
  assert.equal((await vn('DELETE', `/api/skills/${phA}`)).status, 403);
  assert.equal((await ph('DELETE', `/api/skills/${phA}`)).status, 200);
  assert.ok(!(await state()).skills.some((s) => s.id === phA));
});

test('an active skill with entries cannot be deleted, even by central, until it is withdrawn', async () => {
  assert.equal((await state()).skills.find((s) => s.id === phB).entered, true);
  const r = await ph('DELETE', `/api/skills/${phB}`);
  assert.equal(r.status, 400); assert.match(r.data.error, /Withdrawn/);
  assert.equal((await central('DELETE', `/api/skills/${phB}`)).status, 400);
});

test('an active skill used in a meeting cannot be deleted', async () => {
  const id = (await ph('POST', '/api/skills', skill('PH skill C'))).data.id;
  const ok = async (p, what) => { const r = await p; assert.equal(r.status, 200, `${what}: ${JSON.stringify(r.data)}`); return r.data; };
  await ok(central('POST', '/api/meetings', { title: 'Board 1' }), 'meeting');
  const mu = `/api/meetings/${(await state()).meetings[0].id}`;
  await ok(central('PUT', mu, { status: 'live', attendanceOpen: true }), 'live');
  await ok(vn('POST', `${mu}/checkin`, { delegate: 'Rep' }), 'checkin');
  const url = `${mu}/agenda/${(await ok(central('POST', `${mu}/agenda`, { kind: 'registration' }), 'round')).id}`;
  for (let cur; (cur = (await ok(central('POST', `${url}/round`, { action: 'next' }), 'next')).current) !== id;) assert.ok(cur, 'the skill is in the round');
  await ok(vn('POST', `${url}/answer`, { skillId: id, join: true, count: 1 }), 'answer');
  assert.equal((await state()).skills.find((s) => s.id === id).inMeeting, 'Board 1');
  const r = await ph('DELETE', `/api/skills/${id}`);
  assert.equal(r.status, 400); assert.match(r.data.error, /Board 1/);
});

test('a withdrawn skill with entries: host is refused, central deletes it with its entries', async () => {
  const sk = (await state()).skills.find((s) => s.id === phB);
  assert.equal((await ph('PUT', `/api/skills/${phB}`, { ...sk, status: 'Withdrawn' })).status, 200);
  assert.equal((await ph('DELETE', `/api/skills/${phB}`)).status, 400);
  const r = await central('DELETE', `/api/skills/${phB}`);
  assert.equal(r.status, 200); assert.equal(r.data.entries, 1); assert.equal(r.data.files, 1);
  assert.equal((await vn('GET', `/api/files/${fileId}`)).status, 404);
  assert.equal(fs.readdirSync(path.join(dataDir, 'uploads')).includes(fileId), false);
  const s = await state();
  assert.ok(!s.skills.some((x) => x.id === phB)); assert.ok(!s.entries.some((e) => e.id === entry));
});

test('unticked host: bulk delete is central only and only once the country is no longer a host', async () => {
  assert.equal((await central('DELETE', '/api/hosts/SG/skills')).status, 400); // still a host
  assert.equal((await central('PUT', '/api/settings', { ...st, hostCountries: ['PH'] })).status, 200);
  assert.equal((await sg('DELETE', '/api/hosts/SG/skills')).status, 403);
  // a skill of a former host can't be edited, but can be deleted one by one
  const sk = (await state()).skills.find((s) => s.id === sgA);
  assert.equal((await central('PUT', `/api/skills/${sgA}`, sk)).status, 400);
  assert.equal((await central('DELETE', `/api/skills/${sgA}`)).status, 200);
  sgCount = (await state()).skills.filter((x) => x.host === 'SG').length;
  assert.ok(sgCount >= 1);
  const r = await central('DELETE', '/api/hosts/SG/skills');
  assert.equal(r.status, 200); assert.equal(r.data.skills, sgCount);
  assert.ok(!(await state()).skills.some((s) => s.host === 'SG'));
  assert.equal((await central('DELETE', '/api/hosts/SG/skills')).status, 400); // nothing left
});

test('deletions are in the activity log', async () => {
  const s = await state();
  const log = s.log.map((l) => `${l.action} ${l.detail}`).join('\n');
  assert.match(log, /Deleted skill .*PH skill A/);
  assert.match(log, /Deleted skill .*PH skill B.*removed 1 entry/);
  assert.match(log, new RegExp(`Deleted skills of former host SG · ${sgCount} skills?: .*SG skill B`));
});
