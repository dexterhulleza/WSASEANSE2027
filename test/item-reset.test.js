'use strict';
// Resetting one registration round or skill officials item. Run with: npm test
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

let proc, base, dataDir;
before(async () => {
  dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ws27-ireset-'));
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
let mid, mu, rid, oid, vote1;
const state = async (who = central) => (await who('GET', '/api/state')).data;
const meeting = async () => (await state()).meetings.find((m) => m.id === mid);
const ok = async (p, what) => { const r = await p; assert.equal(r.status, 200, `${what}: ${JSON.stringify(r.data)}`); return r.data; };

test('setup: a meeting with a vote, a confirmed round, a late change and recorded officials', async () => {
  await ok(central('POST', '/api/auth/login', { email: 'central@example.org', password: 'central-pass-123' }), 'login');
  for (const c of Object.keys(cl)) {
    const r = await ok(central('POST', '/api/users', { name: c, email: `${c.toLowerCase()}@example.org`, role: 'country', country: c }), 'user');
    await ok(cl[c]('POST', '/api/auth/login', { email: `${c.toLowerCase()}@example.org`, password: r.password }), 'login ' + c);
  }
  await ok(central('PUT', '/api/settings', { windowStart: '', windowEnd: '', hostCountries: ['SG', 'TH', 'PH'],
    registration: { Interest: { open: '2000-01-01', close: '2000-01-02' }, Provisional: { open: '2000-01-03', close: '2099-12-31' }, Definitive: { open: '', close: '' } } }), 'settings');
  mid = (await state()).meetings[0].id; mu = `/api/meetings/${mid}`;
  await ok(central('PUT', mu, { status: 'live', attendanceOpen: true }), 'live');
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

test('the round cannot be reset while skill officials are assigned from it', async () => {
  const r = await central('POST', `${mu}/agenda/${rid}/reset`, {});
  assert.equal(r.status, 409); assert.match(r.data.error, /Reset the skill officials first/);
});

test('resetting the skill officials removes them from the skills and keeps the round', async () => {
  const m0 = await meeting(), it0 = m0.agenda.find((a) => a.id === oid);
  assert.match(it0.reset.effects, /officials recorded on \d+ skill/);
  assert.match(it0.reset.records, /draw/);
  const entries0 = (await state()).entries.length;
  assert.equal((await cl.PH('POST', `${mu}/agenda/${oid}/reset`, { confirm: it0.title })).status, 403);
  assert.equal((await central('POST', `${mu}/agenda/${oid}/reset`, {})).status, 409, 'needs the title');
  const r = await ok(central('POST', `${mu}/agenda/${oid}/reset`, { confirm: it0.title }), 'reset officials');
  assert.match(r.undone, /officials/);
  const s = await state(), m = s.meetings.find((x) => x.id === mid), it = m.agenda.find((a) => a.id === oid);
  assert.ok(!s.skills.some((x) => x.officials), 'no officials left on the skills');
  assert.equal(it.status, 'pending'); assert.deepEqual(it.draws, []); assert.ok(!it.recorded && !it.adoptionId && !it.jcConfirmed);
  assert.ok(!m.agenda.some((a) => a.adoptionOf === oid), 'its adoption item is removed');
  assert.equal(s.entries.length, entries0, 'the round and its entries stay');
  assert.ok(m.agenda.find((a) => a.id === rid).confirmed, 'the round stays confirmed');
  assert.equal(it.reset.records, ''); assert.equal(it.reset.effects, '');
});

test('resetting the round takes back its entries and statuses; the rest of the meeting stays', async () => {
  const m0 = await meeting(), it0 = m0.agenda.find((a) => a.id === rid);
  assert.match(it0.reset.effects, /entries created/);
  assert.match(it0.reset.effects, /entr(y|ies) changed|skill status/);
  const r = await ok(central('POST', `${mu}/agenda/${rid}/reset`, { confirm: it0.title }), 'reset round');
  assert.match(r.undone, /entries created/);
  const s = await state(), m = s.meetings.find((x) => x.id === mid), it = m.agenda.find((a) => a.id === rid);
  assert.equal(s.entries.length, 0, 'every entry the round created is deleted');
  assert.ok(!s.skills.some((x) => ['Official', 'TBD'].includes(x.status)), 'statuses go back');
  assert.ok(!it.confirmed); assert.deepEqual(it.late, []); assert.ok(!it.adoptionId);
  assert.ok(Object.values(it.rounds).every((x) => x.status === 'pending' && !Object.keys(x.answers).length));
  assert.ok(!m.agenda.some((a) => a.adoptionOf), 'adoption items are gone');
  assert.equal(m.status, 'live', 'the meeting stays in session');
  assert.equal(m.present, 4, 'attendance is kept');
  const v = m.agenda.find((a) => a.id === vote1);
  assert.equal(v.decision, 'approved'); assert.equal(v.voted, 1, 'other items keep their votes');
  assert.equal((await central('POST', `${mu}/agenda/${vote1}/reset`, {})).status, 400, 'only rounds and officials');
  // the round can run again
  assert.equal((await central('POST', `${mu}/agenda/${rid}/round`, { action: 'next' })).status, 200);
});

test('after the round is reset, the skill officials item lists no Official Skills', async () => {
  const s = await state(), off = s.meetings.find((x) => x.id === mid).agenda.find((a) => a.id === oid);
  assert.deepEqual(off.queue, [], 'the console follows the skills that are Official now');
  assert.deepEqual(off.posts, {});
  const ph = (await state(cl.PH)).meetings.find((x) => x.id === mid).agenda.find((a) => a.id === oid);
  if (ph) assert.deepEqual(ph.queue, [], 'so do the countries\' screens');
  await ok(central('POST', `${mu}/agenda/${oid}/status`, { status: 'open' }), 'open officials');
  const r = await central('POST', `${mu}/agenda/${oid}/officials`, { action: 'draw' });
  assert.equal(r.status, 409); assert.match(r.data.error, /no Official Skills/);
});

test('a reset can start the registry from zero: all skills Proposed, no entries, no one taking part', async () => {
  // what a reset can't trace: skills marked Official by hand, entries countries made themselves
  const s0 = await state(), skills = s0.skills.filter((k) => !k.status || k.status === 'Proposed').slice(0, 3);
  for (const sk of skills.slice(0, 2)) await ok(central('PUT', `/api/skills/${sk.id}`, { ...sk, status: 'Official' }), 'mark Official');
  await ok(central('PUT', `/api/skills/${skills[2].id}`, { ...skills[2], status: 'TBD' }), 'mark TBD');
  await ok(cl.PH('POST', '/api/entries', { skillId: skills[0].id }), 'PH entry');
  await ok(cl.VN('POST', '/api/entries', { skillId: skills[1].id }), 'VN entry');
  let m = await meeting(), off = m.agenda.find((a) => a.id === oid);
  assert.match(off.reset.registry, /2 entries of 2 countries, 3 skills Official or TBD/);
  assert.deepEqual(off.queue, skills.slice(0, 2).map((k) => k.id).sort((a, b) => off.queue.indexOf(a) - off.queue.indexOf(b)), 'the officials list follows the hand-marked skills');
  assert.ok(Object.keys(off.info.participants).length, 'countries are taking part');
  // the option needs the title, even with nothing else to clear
  assert.equal((await central('POST', `${mu}/agenda/${oid}/reset`, { clean: true })).status, 409);
  assert.equal((await cl.PH('POST', `${mu}/agenda/${oid}/reset`, { clean: true, confirm: off.title })).status, 403);
  const r = await ok(central('POST', `${mu}/agenda/${oid}/reset`, { clean: true, confirm: off.title }), 'clean reset');
  assert.match(r.cleaned, /2 entries/);
  const s = await state();
  assert.equal(s.entries.length, 0, 'every entry is deleted');
  assert.ok(!s.skills.some((k) => ['Official', 'TBD'].includes(k.status) || k.officials), 'every skill is Proposed again');
  m = s.meetings.find((x) => x.id === mid); off = m.agenda.find((a) => a.id === oid);
  assert.deepEqual(off.queue, []); assert.equal(off.reset.registry, '');
  assert.equal(m.records.registry, '');
  assert.ok(s.log.some((l) => /clean slate/.test(l.detail || l.what || JSON.stringify(l))), 'noted in the change log');
});

test('the meeting reset offers the same clean slate', async () => {
  const s0 = await state(), sk = s0.skills.find((k) => !k.status || k.status === 'Proposed');
  await ok(central('PUT', `/api/skills/${sk.id}`, { ...sk, status: 'Official' }), 'mark Official');
  await ok(cl.SG('POST', '/api/entries', { skillId: sk.id }), 'SG entry');
  await ok(central('PUT', mu, { status: 'closed' }), 'close');
  const m0 = await meeting();
  assert.match(m0.records.registry, /1 entry of 1 country, 1 skill Official/);
  const plain = await ok(central('POST', `${mu}/reset`, { confirm: m0.title }), 'plain reset');
  assert.equal(plain.cleaned, '');
  assert.equal((await state()).entries.length, 1, 'without the option, the registry keeps what the meeting did not write');
  assert.equal((await central('POST', `${mu}/reset`, { clean: true })).status, 409, 'needs the title');
  const r = await ok(central('POST', `${mu}/reset`, { clean: true, confirm: m0.title }), 'clean meeting reset');
  assert.match(r.cleaned, /1 entry/);
  const s = await state();
  assert.equal(s.entries.length, 0); assert.ok(!s.skills.some((k) => ['Official', 'TBD'].includes(k.status)));
});
