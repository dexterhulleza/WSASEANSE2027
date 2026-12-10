'use strict';
// Resetting a whole meeting: only the agenda stays; everything connected to it is reset. Run with: npm test
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

let proc, base, dataDir;
before(async () => {
  dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ws27-mreset-'));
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
  return async function call(method, url, body) {
    const headers = { 'X-Requested-With': 'fetch' };
    if (cookie) headers.Cookie = cookie;
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    const res = await fetch(base + url, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
    const sc = res.headers.get('set-cookie'); if (sc) cookie = sc.split(';')[0];
    const text = await res.text(); let data; try { data = JSON.parse(text); } catch { data = text; }
    return { status: res.status, data };
  };
}
const central = client(), cl = { PH: client(), VN: client(), TH: client(), SG: client() };
let mid, mu, rid, oid, vote1, start;
const state = async (who = central) => (await who('GET', '/api/state')).data;
const meeting = async () => (await state()).meetings.find((m) => m.id === mid);
const ok = async (p, what) => { const r = await p; assert.equal(r.status, 200, `${what}: ${JSON.stringify(r.data)}`); return r.data; };
const strip = ({ updatedAt, updatedBy, ...x }) => x;
const registry = async () => { const s = await state(); return { skills: s.skills.map((k) => strip({ id: k.id, status: k.status || 'Proposed', officials: k.officials || null })), entries: s.entries.map((e) => e.id).sort() }; };

test('setup: a meeting with a vote, a confirmed round, a late change and recorded officials', async () => {
  await ok(central('POST', '/api/auth/login', { email: 'central@example.org', password: 'central-pass-123' }), 'login');
  for (const c of Object.keys(cl)) {
    const r = await ok(central('POST', '/api/users', { name: c, email: `${c.toLowerCase()}@example.org`, role: 'country', country: c }), 'user');
    await ok(cl[c]('POST', '/api/auth/login', { email: `${c.toLowerCase()}@example.org`, password: r.password }), 'login ' + c);
  }
  await ok(central('PUT', '/api/settings', { windowStart: '', windowEnd: '', hostCountries: ['SG', 'TH', 'PH'],
    registration: { Interest: { open: '2000-01-01', close: '2000-01-02' }, Provisional: { open: '2000-01-03', close: '2099-12-31' }, Definitive: { open: '', close: '' } } }), 'settings');
  mid = (await state()).meetings[0].id; mu = `/api/meetings/${mid}`;
  start = await registry();
  await ok(central('PUT', mu, { status: 'live', attendanceOpen: true, notice: 'Coffee at 10', settings: { projector: 'summary', showAgenda: true } }), 'live');
  for (const c of Object.keys(cl)) await ok(cl[c]('POST', `${mu}/checkin`, { delegate: 'Rep' }), 'checkin');
  vote1 = (await ok(central('POST', `${mu}/agenda`, { title: 'Adoption of the agenda', choiceSet: 'approve' }), 'item')).id;
  await ok(central('POST', `${mu}/agenda/${vote1}/status`, { status: 'open' }), 'open');
  await ok(cl.PH('POST', `${mu}/agenda/${vote1}/vote`, { choice: 'yes' }), 'vote');
  await ok(central('POST', `${mu}/agenda/${vote1}/status`, { status: 'closed' }), 'close');
  await ok(central('POST', `${mu}/agenda/${vote1}/decision`, { decision: 'approved' }), 'decision');
  rid = (await ok(central('POST', `${mu}/agenda`, { kind: 'registration' }), 'round')).id;
  const url = `${mu}/agenda/${rid}`;
  for (;;) {
    const cur = (await ok(central('POST', `${url}/round`, { action: 'next' }), 'next')).current; if (!cur) break;
    const sk = (await state()).skills.find((s) => s.id === cur), team = sk.type === 'Team';
    for (const [c, n] of Object.entries({ PH: 2, VN: 1, TH: 1, SG: 1 })) await ok(cl[c]('POST', `${url}/answer`, { skillId: cur, join: true, count: team ? 1 : n }), 'answer');
  }
  const ad = (await ok(central('POST', `${url}/adoption`, {}), 'adoption')).id;
  await ok(central('POST', `${mu}/agenda/${ad}/status`, { status: 'open' }), 'open ad');
  for (const c of Object.keys(cl)) await ok(cl[c]('POST', `${mu}/agenda/${ad}/vote`, { choice: 'yes' }), 'vote ad');
  await ok(central('POST', `${mu}/agenda/${ad}/status`, { status: 'closed' }), 'close ad');
  await ok(central('POST', `${mu}/agenda/${ad}/decision`, { decision: 'approved' }), 'approve ad');
  await ok(central('POST', `${url}/confirm`, {}), 'confirm');
  const first = (await meeting()).agenda.find((a) => a.id === rid).queue.find((id) => true);
  await ok(central('POST', `${url}/late`, { action: 'request', country: 'VN', skillId: first, join: false }), 'late');
  oid = (await ok(central('POST', `${mu}/agenda`, { kind: 'officials' }), 'officials')).id;
  const ou = `${mu}/agenda/${oid}/officials`;
  await ok(central('POST', `${mu}/agenda/${oid}/status`, { status: 'open' }), 'open off');
  await ok(central('POST', ou, { action: 'draw' }), 'draw');
  await ok(central('POST', ou, { action: 'confirm-jc' }), 'confirm-jc');
  const it = (await meeting()).agenda.find((a) => a.id === oid);
  for (const id of it.queue) {
    const p = it.info.participants[id];
    await ok(central('POST', ou, { action: 'set-ce', skillId: id, ce: p[0], dce: p[1] }), 'set-ce');
    await ok(central('POST', ou, { action: 'agree', skillId: id }), 'agree');
  }
  const oad = (await ok(central('POST', ou, { action: 'adopt' }), 'adopt')).id;
  await ok(central('POST', `${mu}/agenda/${oad}/status`, { status: 'open' }), 'open oad');
  await ok(cl.PH('POST', `${mu}/agenda/${oad}/vote`, { choice: 'yes' }), 'vote oad');
  await ok(central('POST', `${mu}/agenda/${oad}/status`, { status: 'closed' }), 'close oad');
  await ok(central('POST', `${mu}/agenda/${oad}/decision`, { decision: 'approved' }), 'approve oad');
  await ok(central('POST', ou, { action: 'record' }), 'record');
  const s = await state();
  assert.ok(s.skills.some((x) => x.officials), 'officials recorded');
  assert.ok(s.entries.some((e) => e.source && e.source.item === rid), 'entries created');
});

test('a meeting reset leaves only the agenda: every connected record is reset too', async () => {
  const m0 = await meeting(), titles = m0.agenda.filter((a) => !a.adoptionOf).map((a) => [a.id, a.title]);
  assert.ok(m0.agenda.some((a) => a.adoptionOf), 'the meeting has adoption items');
  await ok(central('PUT', mu, { status: 'closed' }), 'close');
  await ok(central('POST', `${mu}/reset`, { confirm: m0.title }), 'reset');
  const s = await state(), m = s.meetings.find((x) => x.id === mid);
  // the agenda list stays, in order, without the adoption items the meeting added
  assert.deepEqual(m.agenda.map((a) => [a.id, a.title]), titles);
  // the meeting itself
  assert.equal(m.status, 'upcoming'); assert.equal(m.present, 0); assert.deepEqual(m.attendance, {});
  assert.equal(m.attendanceOpen, false); assert.equal(m.notice, '');
  assert.equal(m.settings.projector, 'auto', 'the projector goes back to the open item');
  assert.equal(m.settings.showAgenda, true, 'the meeting\'s own options stay');
  assert.equal(m.records.effects, ''); assert.ok(!m.trail);
  // every item
  for (const a of m.agenda) {
    assert.equal(a.status, 'pending', a.title); assert.equal(a.decision, '', a.title); assert.equal(a.voted, 0, a.title);
    assert.ok(!a.openedAt && !a.closedAt && !a.adoptionId, a.title);
  }
  const r = m.agenda.find((a) => a.id === rid);
  assert.ok(!r.confirmed && !r.current); assert.deepEqual(r.late, []);
  assert.ok(Object.values(r.rounds).every((x) => x.status === 'pending' && !Object.keys(x.answers).length), 'no answers');
  const o = m.agenda.find((a) => a.id === oid);
  assert.deepEqual(o.draws, []); assert.ok(!o.jcConfirmed && !o.recorded && !o.current);
  assert.deepEqual(o.queue, [], 'no skill is Official any more, so the officials list is empty');
  assert.deepEqual(o.posts, {});
  // the registry: skills and entries exactly as before the meeting
  assert.deepEqual(await registry(), start);
  // a country sees a clean meeting too
  const ph = (await state(cl.PH)).meetings.find((x) => x.id === mid);
  assert.equal(ph.present, 0); assert.ok(!ph.agenda.some((a) => a.myVote || a.decision));
  // and it can be held again from the start
  await ok(central('PUT', mu, { status: 'live', attendanceOpen: true }), 'live again');
  await ok(cl.PH('POST', `${mu}/checkin`, { delegate: 'Rep' }), 'check in again');
  assert.equal((await central('POST', `${mu}/agenda/${rid}/round`, { action: 'next' })).status, 200);
});
