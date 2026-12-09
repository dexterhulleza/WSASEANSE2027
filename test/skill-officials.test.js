'use strict';
// End-to-end checks of the skill officials item (draw of Jury Chairpersons, Chief Expert and Deputy). Run with: npm test
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

let proc, base, dataDir;

before(async () => {
  dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ws27-officials-'));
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


const central = client(), vn = client();
let mid, oid, skills;
const state = async (who) => (await who('GET', '/api/state')).data;
const item = async (who) => (await state(who)).meetings.find((m) => m.id === mid).agenda.find((a) => a.id === oid);
const sk = (name) => skills.find((s) => s.name === name);
const PART = { 'Cloud Computing': ['VN', 'PH', 'TH'], Welding: ['VN', 'PH', 'SG', 'MY'], Cooking: ['VN', 'PH', 'TH', 'SG', 'MY', 'ID'], Mechatronics: ['TH', 'VN', 'PH'] };
const TD = ['VN', 'PH', 'TH', 'SG', 'MY', 'ID', 'BN'];
const ALL = ['BN', 'ID', 'KH', 'LA', 'MM', 'MY', 'PH', 'SG', 'TH', 'TL', 'VN'];

test('setup: Official Skills with entries, Technical Delegates, a live meeting', async () => {
  assert.equal((await central('POST', '/api/auth/login', { email: 'central@example.org', password: 'central-pass-123' })).status, 200);
  const r = await central('POST', '/api/users', { name: 'VN', email: 'vn@example.org', role: 'country', country: 'VN' });
  assert.equal((await vn('POST', '/api/auth/login', { email: 'vn@example.org', password: r.data.password })).status, 200);
  assert.equal((await central('PUT', '/api/settings', { windowStart: '', windowEnd: '', hostCountries: ['SG', 'TH', 'PH'],
    registration: { Interest: { open: '2000-01-01', close: '2000-01-02' }, Provisional: { open: '2000-01-03', close: '2099-12-31' }, Definitive: { open: '', close: '' } } })).status, 200);
  skills = (await state(central)).skills;
  for (const [name, cs] of Object.entries(PART)) {
    const s = sk(name);
    assert.equal((await central('PUT', `/api/skills/${s.id}`, { ...s, status: 'Official' })).status, 200);
    for (const c of cs) assert.equal((await central('POST', '/api/entries', { skillId: s.id, country: c, expert: c === 'PH' ? 'Rosa Cruz' : '' })).status, 200);
  }
  for (const c of TD) assert.equal((await central('POST', '/api/delegates', { country: c, role: 'td', name: `TD of ${c}` })).status, 200);
  const s = await state(central); skills = s.skills; mid = s.meetings[0].id;
  assert.equal((await central('PUT', `/api/meetings/${mid}`, { status: 'live', attendanceOpen: true })).status, 200);
  assert.equal((await vn('POST', `/api/meetings/${mid}/checkin`, { delegate: 'Rep' })).status, 200);
});

test('the item lists the Official Skills, sector by sector', async () => {
  const r = await central('POST', `/api/meetings/${mid}/agenda`, { kind: 'officials' });
  assert.equal(r.status, 200); oid = r.data.id;
  const it = await item(central);
  assert.equal(it.kind, 'officials');
  assert.deepEqual(it.queue.map((id) => skills.find((s) => s.id === id).name), ['Cloud Computing', 'Mechatronics', 'Welding', 'Cooking']);
  // the draw is per country: every member country is in it, named or not
  assert.deepEqual([...it.info.eligible].sort(), ALL);
  assert.deepEqual([...it.info.unnamed].sort(), ['KH', 'LA', 'MM', 'TL']);
  assert.deepEqual(it.info.participants[sk('Welding').id], ['MY', 'PH', 'SG', 'VN']);
  assert.equal(it.info.experts[sk('Cooking').id].PH, 'Rosa Cruz');
});

test('the draw: equal shares, neutral where possible, reproducible, logged', async () => {
  const url = `/api/meetings/${mid}/agenda/${oid}/officials`;
  assert.equal((await vn('POST', url, { action: 'draw' })).status, 403);
  assert.equal((await central('POST', url, { action: 'draw' })).status, 409, 'item not started');
  assert.equal((await central('POST', `/api/meetings/${mid}/agenda/${oid}/status`, { status: 'open' })).status, 200);
  assert.equal((await central('POST', url, { action: 'draw' })).status, 200);
  let it = await item(central);
  const shares = (x) => { const n = Object.fromEntries(ALL.map((c) => [c, 0])); for (const id of x.queue) n[x.posts[id].jc]++; return Object.values(n); };
  assert.ok(Math.max(...shares(it)) - Math.min(...shares(it)) <= 1, 'equal shares');
  const d = it.draws[0];
  assert.equal(d.code.length, 64);
  for (const id of it.queue) if (!d.notNeutral.includes(id)) assert.ok(!d.blocked[id].includes(it.posts[id].jc), 'neutral unless marked');
  assert.equal((await central('POST', url, { action: 'verify' })).data.match, true);
  assert.equal((await central('POST', url, { action: 'draw' })).status, 400, 'a redraw needs a reason');
  // many draws: always equal, and as neutral as the shares allow
  for (let k = 0; k < 15; k++) {
    assert.equal((await central('POST', url, { action: 'draw', reason: `test ${k}` })).status, 200);
    it = await item(central);
    assert.ok(Math.max(...shares(it)) - Math.min(...shares(it)) <= 1);
    // with these shares, no other assignment gives more skills a neutral chair (checked by trying every order)
    const dr = it.draws.at(-1), slots = it.queue.map((id) => it.posts[id].jc), neutralCount = (perm) => perm.filter((c, i) => !dr.blocked[it.queue[i]].includes(c)).length;
    const perms = (a) => (a.length <= 1 ? [a] : a.flatMap((x, i) => perms([...a.slice(0, i), ...a.slice(i + 1)]).map((p) => [x, ...p])));
    assert.equal(neutralCount(slots), Math.max(...perms(slots).map(neutralCount)));
    assert.equal(dr.notNeutral.length, it.queue.length - neutralCount(slots));
  }
  assert.equal(it.draws.length, 16);
  // the neutral rule can be switched off; the Chair can change a chair by agreement
  assert.equal((await central('POST', url, { action: 'neutral', on: false })).status, 200);
  assert.equal((await central('POST', url, { action: 'set-jc', skillId: sk('Welding').id, country: 'XX' })).status, 400, 'not a member country');
  // a country without a registered Technical Delegate can chair; the name follows
  assert.equal((await central('POST', url, { action: 'set-jc', skillId: sk('Mechatronics').id, country: 'KH' })).status, 200);
  assert.equal((await central('POST', url, { action: 'set-jc', skillId: sk('Welding').id, country: 'PH' })).status, 200);
  it = await item(central);
  assert.deepEqual([it.posts[sk('Welding').id].jc, it.posts[sk('Welding').id].jcBy, it.neutral], ['PH', 'chair', false]);
  assert.equal((await central('DELETE', `/api/meetings/${mid}/agenda/${oid}`)).status, 409, 'kept in the record');
  const csv = (await central('GET', `/api/export/meeting-${mid}.csv`)).data;
  assert.match(csv, new RegExp(`Code ${d.code}`));
});

test('Chief Expert and Deputy: from the countries taking part, never the same', async () => {
  const url = `/api/meetings/${mid}/agenda/${oid}/officials`, cloud = sk('Cloud Computing').id;
  assert.equal((await central('POST', url, { action: 'record' })).status, 409, 'chairs not confirmed');
  assert.equal((await central('POST', url, { action: 'confirm-jc' })).status, 200);
  assert.equal((await central('POST', url, { action: 'draw', reason: 'x' })).status, 409, 'confirmed');
  assert.equal((await central('POST', url, { action: 'call', skillId: cloud })).status, 200);
  assert.equal((await central('POST', url, { action: 'set-ce', skillId: cloud, ce: 'SG' })).status, 400, 'SG does not take part');
  assert.equal((await central('POST', url, { action: 'set-ce', skillId: cloud, ce: 'PH', dce: 'PH' })).status, 400);
  assert.equal((await central('POST', url, { action: 'set-ce', skillId: cloud, ce: 'PH' })).status, 200);
  assert.equal((await central('POST', url, { action: 'agree', skillId: cloud })).status, 400, 'deputy missing');
  assert.equal((await central('POST', url, { action: 'set-ce', skillId: cloud, dce: 'VN' })).status, 200);
  // a country sees the skill in hand and the posts as they are agreed
  const seen = await item(vn);
  assert.equal(seen.current, cloud); assert.deepEqual([seen.posts[cloud].ce, seen.posts[cloud].dce], ['PH', 'VN']);
  const a = await central('POST', url, { action: 'agree', skillId: cloud });
  assert.equal(a.status, 200); assert.equal(a.data.next, sk('Mechatronics').id);
  assert.equal((await central('POST', url, { action: 'set-ce', skillId: cloud, ce: 'TH' })).status, 409, 'agreed');
  assert.equal((await central('POST', url, { action: 'record' })).status, 409, 'skills left');
  for (const name of ['Mechatronics', 'Welding', 'Cooking']) {
    const id = sk(name).id, [c1, c2] = PART[name];
    assert.equal((await central('POST', url, { action: 'set-ce', skillId: id, ce: c1, dce: c2 })).status, 200);
    assert.equal((await central('POST', url, { action: 'agree', skillId: id })).status, 200);
  }
  // the members adopt the list before it is recorded
  assert.equal((await central('POST', url, { action: 'record' })).status, 409, 'not put to the members');
  assert.equal((await vn('POST', url, { action: 'adopt' })).status, 403);
  const ad = await central('POST', url, { action: 'adopt' });
  assert.equal(ad.status, 200);
  assert.equal((await central('POST', url, { action: 'adopt' })).status, 409, 'only once');
  assert.equal((await central('POST', url, { action: 'unagree', skillId: cloud })).status, 409, 'frozen during adoption');
  const m1 = (await state(central)).meetings.find((m) => m.id === mid), adi = m1.agenda.findIndex((a) => a.id === ad.data.id);
  assert.equal(m1.agenda[adi - 1].id, oid, 'adoption item follows the officials item');
  assert.equal(m1.agenda[adi - 1].status, 'closed');
  assert.equal(m1.agenda[adi].options.yes, 'Adopt');
  assert.match(m1.agenda[adi].description, /4 Official Skills/);
  // deleting the adoption item (no votes yet) unfreezes the list; putting it again works
  assert.equal((await central('DELETE', `/api/meetings/${mid}/agenda/${ad.data.id}`)).status, 200);
  assert.equal((await central('POST', `/api/meetings/${mid}/agenda/${oid}/status`, { status: 'open' })).status, 200);
  assert.equal((await central('POST', url, { action: 'unagree', skillId: cloud })).status, 200);
  assert.equal((await central('POST', url, { action: 'agree', skillId: cloud })).status, 200);
  const ad2 = (await central('POST', url, { action: 'adopt' })).data.id, aurl = `/api/meetings/${mid}/agenda/${ad2}`;
  assert.equal((await central('POST', `/api/meetings/${mid}/agenda/${oid}/status`, { status: 'open' })).status, 409, 'with the members');
  assert.equal((await central('POST', `${aurl}/status`, { status: 'open' })).status, 200);
  const ballot = (await state(vn)).meetings.find((m) => m.id === mid).agenda.find((a) => a.id === ad2);
  assert.equal(ballot.results.kind, 'officials');
  assert.deepEqual([ballot.results.posts[cloud].ce, ballot.results.posts[cloud].dce], ['PH', 'VN']);
  assert.equal((await vn('POST', `${aurl}/vote`, { choice: 'yes' })).status, 200);
  assert.equal((await central('POST', `${aurl}/status`, { status: 'closed' })).status, 200);
  assert.equal((await central('POST', url, { action: 'record' })).status, 409, 'decision not recorded');
  assert.equal((await central('POST', `${aurl}/decision`, { decision: 'approved' })).status, 200);
  const r = await central('POST', url, { action: 'record' });
  assert.equal(r.status, 200);
  assert.equal((await central('DELETE', aurl)).status, 409, 'recorded');
  const s = (await state(vn)).skills.find((x) => x.id === sk('Cooking').id);
  assert.deepEqual([s.officials.ce, s.officials.dce], ['VN', 'PH']);
  assert.equal(s.officialNames.jc, TD.includes(s.officials.jc) ? `TD of ${s.officials.jc}` : '');
  // Mechatronics is chaired by Cambodia, which had no Technical Delegate: the name appears once one is registered
  const mech = () => state(vn).then((x) => x.skills.find((y) => y.id === sk('Mechatronics').id));
  assert.deepEqual([(await mech()).officials.jc, (await mech()).officialNames.jc], ['KH', '']);
  assert.equal((await central('POST', '/api/delegates', { country: 'KH', role: 'td', name: 'TD of KH' })).status, 200);
  assert.equal((await mech()).officialNames.jc, 'TD of KH');
  assert.equal(s.officialNames.dce, 'Rosa Cruz');
  assert.equal((await central('POST', url, { action: 'reopen-jc' })).status, 409, 'recorded');
});

test('resetting the meeting removes the officials it recorded on the skills', async () => {
  const m0 = (await state(central)).meetings.find((m) => m.id === mid);
  assert.match(m0.records.effects, /officials recorded on \d+ skill/);
  assert.equal((await central('PUT', `/api/meetings/${mid}`, { status: 'closed' })).status, 200);
  assert.equal((await central('POST', `/api/meetings/${mid}/reset`, {})).status, 409, 'needs the title');
  const r = await central('POST', `/api/meetings/${mid}/reset`, { confirm: m0.title });
  assert.equal(r.status, 200);
  const s = await state(central);
  assert.ok(!s.skills.some((x) => x.officials), 'no officials left on any skill');
  assert.equal(s.meetings.find((m) => m.id === mid).records.effects, '');
});
