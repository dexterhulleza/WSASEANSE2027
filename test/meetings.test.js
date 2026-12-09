'use strict';
// End-to-end checks of the meeting (roll call and voting) rules. Run with: npm test
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

let proc, base, dataDir;

before(async () => {
  dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ws27-meet-'));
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
    let payload;
    if (body !== undefined) { payload = JSON.stringify(body); headers['Content-Type'] = 'application/json'; }
    const res = await fetch(base + url, { method, headers, body: payload });
    const sc = res.headers.get('set-cookie'); if (sc) cookie = sc.split(';')[0];
    const text = await res.text(); let data; try { data = JSON.parse(text); } catch { data = text; }
    return { status: res.status, data };
  };
}

const central = client(), ph = client(), ph2 = client(), th = client(), sg = client();
let mid, item1, item2, info;
const meeting = async (who) => (await who('GET', '/api/state')).data.meetings.find((m) => m.id === mid);

test('setup: central and country accounts', async () => {
  assert.equal((await central('POST', '/api/auth/login', { email: 'central@example.org', password: 'central-pass-123' })).status, 200);
  for (const [who, email, country] of [[ph, 'ph@example.org', 'PH'], [ph2, 'ph2@example.org', 'PH'], [th, 'th@example.org', 'TH'], [sg, 'sg@example.org', 'SG']]) {
    const r = await central('POST', '/api/users', { name: email, email, role: 'country', country });
    assert.equal(r.status, 200);
    assert.equal((await who('POST', '/api/auth/login', { email, password: r.data.password })).status, 200);
  }
});

test('the 1st OCM is created on first start; only central creates and runs meetings', async () => {
  const s = await central('GET', '/api/state');
  const first = s.data.meetings.find((m) => m.title === '1st Organizing Committee Meeting');
  assert.ok(first); assert.equal(first.status, 'upcoming'); mid = first.id;
  assert.equal((await ph('POST', '/api/meetings', { title: 'Mine' })).status, 403);
  assert.equal((await ph('PUT', `/api/meetings/${mid}`, { status: 'live' })).status, 403);
  item1 = (await central('POST', `/api/meetings/${mid}/agenda`, { title: 'Adoption of the agenda', choiceSet: 'approve' })).data.id;
  info = (await central('POST', `/api/meetings/${mid}/agenda`, { title: 'Welcome remarks', choiceSet: 'none' })).data.id;
  item2 = (await central('POST', `/api/meetings/${mid}/agenda`, { title: 'Terms of reference', choiceSet: 'accept', remarksRule: 'required_dissent', labels: { no: 'Object' } })).data.id;
  assert.ok(item1 && info && item2);
});

test('nothing happens until the meeting is in session and the roll call is open', async () => {
  assert.equal((await ph('POST', `/api/meetings/${mid}/checkin`, { delegate: 'Rep' })).status, 409);
  assert.equal((await central('POST', `/api/meetings/${mid}/agenda/${item1}/status`, { status: 'open' })).status, 409);
  assert.equal((await central('PUT', `/api/meetings/${mid}`, { status: 'live' })).status, 200);
  assert.equal((await ph('POST', `/api/meetings/${mid}/checkin`, { delegate: 'Rep' })).status, 409, 'roll call still closed');
  assert.equal((await central('PUT', `/api/meetings/${mid}`, { attendanceOpen: true })).status, 200);
  assert.equal((await ph('POST', `/api/meetings/${mid}/checkin`, { delegate: '' })).status, 400);
  assert.equal((await ph('POST', `/api/meetings/${mid}/checkin`, { delegate: 'Official Delegate' })).status, 200);
  assert.equal((await th('POST', `/api/meetings/${mid}/checkin`, { delegate: 'Head of Delegation' })).status, 200);
  assert.equal((await central('POST', `/api/meetings/${mid}/checkin`, { delegate: 'x' })).status, 403, 'central marks attendance, not checks in');
  const m = await meeting(central);
  assert.equal(m.present, 2); assert.equal(m.quorum, 6); assert.equal(m.quorumMet, false);
});

test('only one meeting can be in session', async () => {
  const other = (await central('POST', '/api/meetings', { title: '2nd OCM' })).data.id;
  assert.equal((await central('PUT', `/api/meetings/${other}`, { status: 'live' })).status, 409);
  assert.equal((await central('DELETE', `/api/meetings/${other}`)).status, 200);
});

test('one vote per country, from present countries only, while the item is open', async () => {
  assert.equal((await ph('POST', `/api/meetings/${mid}/agenda/${item1}/vote`, { choice: 'yes' })).status, 409, 'not open yet');
  assert.equal((await central('POST', `/api/meetings/${mid}/agenda/${item1}/status`, { status: 'open' })).status, 200);
  assert.equal((await ph('POST', `/api/meetings/${mid}/agenda/${item1}/vote`, { choice: 'maybe' })).status, 400);
  assert.equal((await ph('POST', `/api/meetings/${mid}/agenda/${item1}/vote`, { choice: 'yes', remarks: 'Fine' })).status, 200);
  assert.equal((await ph2('POST', `/api/meetings/${mid}/agenda/${item1}/vote`, { choice: 'no' })).status, 200, 'second PH account changes the PH vote');
  assert.equal((await sg('POST', `/api/meetings/${mid}/agenda/${item1}/vote`, { choice: 'yes' })).status, 409, 'SG is not present');
  assert.equal((await central('POST', `/api/meetings/${mid}/agenda/${item1}/vote`, { choice: 'yes' })).status, 403);
  assert.equal((await th('POST', `/api/meetings/${mid}/agenda/${item1}/vote`, { choice: 'yes' })).status, 200);
  const m = await meeting(central), it = m.agenda.find((a) => a.id === item1);
  assert.deepEqual(it.tally, { yes: 1, abstain: 0, no: 1 });
  assert.equal(Object.keys(it.votes).length, 2);
});

test('a country sees only the item in hand, and no tally while voting is open', async () => {
  const m = await meeting(ph);
  assert.equal(m.agenda.length, 1); assert.equal(m.agenda[0].id, item1);
  assert.equal(m.agenda[0].tally, null); assert.equal(m.agenda[0].votes, null);
  assert.equal(m.agenda[0].myVote.choice, 'no');
  assert.equal(m.agenda[0].voted, 2, 'progress shown by default');
  assert.deepEqual(Object.keys(m.attendance), ['PH'], 'no other country attendance');
  await central('PUT', `/api/meetings/${mid}`, { settings: { showProgress: false } });
  assert.equal((await meeting(ph)).agenda[0].voted, null);
});

test('results follow the meeting setting; per-country votes only when switched on', async () => {
  await central('POST', `/api/meetings/${mid}/agenda/${item1}/status`, { status: 'closed' });
  let it = (await meeting(ph)).agenda.find((a) => a.id === item1);
  assert.deepEqual(it.tally, { yes: 1, abstain: 0, no: 1 }); assert.equal(it.votes, null);
  await central('PUT', `/api/meetings/${mid}`, { settings: { results: 'decided' } });
  assert.equal((await meeting(ph)).agenda.find((a) => a.id === item1).tally, null, 'hidden until the decision');
  await central('POST', `/api/meetings/${mid}/agenda/${item1}/decision`, { decision: 'approved' });
  it = (await meeting(ph)).agenda.find((a) => a.id === item1);
  assert.ok(it.tally); assert.equal(it.decision, 'approved');
  await central('PUT', `/api/meetings/${mid}`, { settings: { results: 'hidden' } });
  it = (await meeting(ph)).agenda.find((a) => a.id === item1);
  assert.equal(it.tally, null); assert.equal(it.decision, '', 'decision hidden too');
  await central('PUT', `/api/meetings/${mid}`, { settings: { results: 'closed', showBreakdown: true } });
  it = (await meeting(th)).agenda.find((a) => a.id === item1);
  assert.equal(it.votes.PH.choice, 'no');
});

test('remarks can be required for dissent; vote changes can be switched off', async () => {
  await central('POST', `/api/meetings/${mid}/agenda/${item2}/status`, { status: 'open' });
  assert.equal((await ph('POST', `/api/meetings/${mid}/agenda/${item2}/vote`, { choice: 'no', remarks: '' })).status, 400);
  assert.equal((await ph('POST', `/api/meetings/${mid}/agenda/${item2}/vote`, { choice: 'no', remarks: 'Needs observer status' })).status, 200);
  assert.equal((await meeting(ph)).agenda.find((a) => a.id === item2).options.no, 'Object', 'custom label');
  await central('PUT', `/api/meetings/${mid}`, { settings: { allowChange: false } });
  assert.equal((await ph('POST', `/api/meetings/${mid}/agenda/${item2}/vote`, { choice: 'yes' })).status, 409);
  assert.equal((await central('PUT', `/api/meetings/${mid}/agenda/${item2}`, { choiceSet: 'approve' })).status, 409, 'choices locked after votes');
  assert.equal((await central('DELETE', `/api/meetings/${mid}/agenda/${item2}`)).status, 409);
});

test('central preview, CSV export, closing the meeting, and the activity log', async () => {
  const p = await central('GET', `/api/meetings/${mid}/preview/PH`);
  assert.equal(p.status, 200); assert.equal(p.data.me, 'PH'); assert.equal(p.data.focus.openId, item2);
  assert.equal((await ph('GET', `/api/meetings/${mid}/preview/TH`)).status, 403);
  const csv = await central('GET', `/api/export/meeting-${mid}.csv`);
  assert.equal(csv.status, 200); assert.match(csv.data, /Terms of reference/); assert.match(csv.data, /Needs observer status/);
  assert.equal((await ph('GET', `/api/export/meeting-${mid}.csv`)).status, 403);
  assert.equal((await central('PUT', `/api/meetings/${mid}`, { status: 'closed' })).status, 200);
  const m = await meeting(central);
  assert.equal(m.agenda.find((a) => a.id === item2).status, 'closed'); assert.equal(m.attendanceOpen, false);
  assert.equal((await ph('POST', `/api/meetings/${mid}/agenda/${item2}/vote`, { choice: 'yes' })).status, 409);
  assert.equal((await meeting(ph)).agenda.length, 3, 'a closed meeting shows its whole agenda');
  assert.equal((await central('DELETE', `/api/meetings/${mid}`)).status, 409, 'meeting with votes is kept');
  const log = (await central('GET', '/api/state')).data.log.map((l) => l.action);
  for (const a of ['Voted', 'Changed vote', 'Opened voting', 'Closed voting', 'Recorded decision', 'Confirmed attendance', 'Closed meeting']) assert.ok(log.includes(a), a);
});

test('a new meeting can copy the agenda of an earlier one; copies start fresh', async () => {
  const src = await meeting(central);
  assert.equal((await ph('POST', '/api/meetings', { title: '2nd', copyFrom: mid })).status, 403);
  assert.equal((await central('POST', '/api/meetings', { title: '2nd', copyFrom: mid, items: [] })).status, 400);
  const r = await central('POST', '/api/meetings', { title: '2nd Organizing Committee Meeting', copyFrom: mid, items: [item1, item2] });
  assert.equal(r.status, 200); assert.equal(r.data.copied, 2);
  const m2 = (await central('GET', '/api/state')).data.meetings.find((m) => m.id === r.data.id);
  assert.deepEqual(m2.agenda.map((a) => a.title), ['Adoption of the agenda', 'Terms of reference']);
  const tor = m2.agenda[1], old = src.agenda.find((a) => a.id === item2);
  assert.notEqual(tor.id, item2);
  assert.equal(tor.status, 'pending'); assert.equal(tor.decision, ''); assert.equal(tor.voted, 0);
  assert.equal(tor.choiceSet, 'accept'); assert.equal(tor.remarksRule, 'required_dissent'); assert.deepEqual(tor.labels, old.labels);
  assert.deepEqual(m2.settings, src.settings, 'settings copied');
  assert.equal(m2.status, 'upcoming'); assert.deepEqual(m2.attendance, {});
  // the source is untouched
  assert.equal((await meeting(central)).agenda.find((a) => a.id === item2).status, 'closed');
  // copy everything (no list), and into an existing meeting
  const all = await central('POST', '/api/meetings', { title: '3rd', copyFrom: mid, copySettings: false });
  assert.equal(all.data.copied, 3);
  const e = (await central('POST', '/api/meetings', { title: 'Empty' })).data.id;
  assert.equal((await central('POST', `/api/meetings/${e}/agenda/copy`, { from: e })).status, 400);
  assert.equal((await ph('POST', `/api/meetings/${e}/agenda/copy`, { from: mid })).status, 403);
  const c = await central('POST', `/api/meetings/${e}/agenda/copy`, { from: mid, items: [info] });
  assert.equal(c.status, 200); assert.equal(c.data.copied, 1);
  const me = (await central('GET', '/api/state')).data.meetings.find((m) => m.id === e);
  assert.equal(me.agenda[0].title, 'Welcome remarks'); assert.equal(me.agenda[0].choiceSet, 'none');
  for (const id of [r.data.id, all.data.id, e]) assert.equal((await central('DELETE', `/api/meetings/${id}`)).status, 200);
});

test('any meeting can be deleted once closed; one with a record needs its title typed to confirm', async () => {
  const m = await meeting(central);
  assert.equal(m.records.any, true); assert.ok(m.records.votes > 0); assert.match(m.records.text, /votes?/);
  assert.equal((await ph('DELETE', `/api/meetings/${mid}`, { confirm: m.title })).status, 403);
  assert.equal((await central('DELETE', `/api/meetings/${mid}`)).status, 409, 'no confirmation');
  assert.equal((await central('DELETE', `/api/meetings/${mid}`, { confirm: 'wrong title' })).status, 409);
  // a live meeting must be closed first
  const live = (await central('POST', '/api/meetings', { title: 'Live one' })).data.id;
  assert.equal((await central('PUT', `/api/meetings/${live}`, { status: 'live' })).status, 200);
  assert.equal((await central('DELETE', `/api/meetings/${live}`)).status, 409);
  assert.equal((await central('PUT', `/api/meetings/${live}`, { status: 'closed' })).status, 200);
  assert.equal((await central('DELETE', `/api/meetings/${live}`)).status, 200, 'no record: no confirmation needed');
  // with the title typed, the meeting and its record go; the log keeps a note of it
  assert.equal((await central('DELETE', `/api/meetings/${mid}`, { confirm: m.title })).status, 200);
  const st = (await central('GET', '/api/state')).data;
  assert.ok(!st.meetings.some((x) => x.id === mid));
  const entry = st.log.find((l) => l.action === 'Deleted meeting' && l.detail && l.detail.includes(m.title));
  assert.ok(entry, 'logged'); assert.match(entry.detail, /votes?/);
});

test('a meeting can be reset: the agenda stays, nothing recorded stays', async () => {
  const id = (await central('POST', '/api/meetings', { title: 'Reset me' })).data.id;
  const i1 = (await central('POST', `/api/meetings/${id}/agenda`, { title: 'Budget', choiceSet: 'approve', remarksRule: 'required_dissent' })).data.id;
  assert.equal((await central('PUT', `/api/meetings/${id}`, { status: 'live', attendanceOpen: true })).status, 200);
  assert.equal((await ph('POST', `/api/meetings/${id}/checkin`, { delegate: 'Ana' })).status, 200);
  assert.equal((await central('POST', `/api/meetings/${id}/agenda/${i1}/status`, { status: 'open' })).status, 200);
  assert.equal((await ph('POST', `/api/meetings/${id}/agenda/${i1}/vote`, { choice: 'yes' })).status, 200);
  assert.equal((await central('POST', `/api/meetings/${id}/reset`, { confirm: 'Reset me' })).status, 409, 'live');
  assert.equal((await central('PUT', `/api/meetings/${id}`, { status: 'closed' })).status, 200);
  assert.equal((await central('POST', `/api/meetings/${id}/agenda/${i1}/decision`, { decision: 'approved' })).status, 200);
  assert.equal((await ph('POST', `/api/meetings/${id}/reset`, { confirm: 'Reset me' })).status, 403);
  assert.equal((await central('POST', `/api/meetings/${id}/reset`)).status, 409, 'needs the title');
  const r = await central('POST', `/api/meetings/${id}/reset`, { confirm: 'Reset me' });
  assert.equal(r.status, 200); assert.equal(r.data.kept, 1);
  const m = (await central('GET', '/api/state')).data.meetings.find((x) => x.id === id);
  assert.equal(m.status, 'upcoming'); assert.deepEqual(m.attendance, {}); assert.equal(m.records.any, false);
  const it = m.agenda[0];
  assert.deepEqual([it.id, it.title, it.choiceSet, it.remarksRule, it.status, it.decision, it.voted], [i1, 'Budget', 'approve', 'required_dissent', 'pending', '', 0]);
  // with nothing recorded, no title is needed; then it can be deleted without one
  assert.equal((await central('POST', `/api/meetings/${id}/reset`)).status, 200);
  assert.ok((await central('GET', '/api/state')).data.log.some((l) => l.action === 'Reset meeting'));
  assert.equal((await central('DELETE', `/api/meetings/${id}`)).status, 200);
});
