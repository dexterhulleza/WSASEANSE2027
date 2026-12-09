'use strict';
// End-to-end checks of the Provisional registration round (sectors, answers, entry creation). Run with: npm test
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

let proc, base, dataDir;

before(async () => {
  dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ws27-round-'));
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


const central = client(), ph = client(), vn = client(), th = client(), sg = client();
let mid, rid, skills;
const state = async (who) => (await who('GET', '/api/state')).data;
const meeting = async (who) => (await state(who)).meetings.find((m) => m.id === mid);
const roundItem = async (who) => (await meeting(who)).agenda.find((a) => a.id === rid);
const sk = (name) => skills.find((s) => s.name === name);

test('setup: accounts, live meeting, roll call', async () => {
  assert.equal((await central('POST', '/api/auth/login', { email: 'central@example.org', password: 'central-pass-123' })).status, 200);
  for (const [who, email, country] of [[ph, 'ph@example.org', 'PH'], [vn, 'vn@example.org', 'VN'], [th, 'th@example.org', 'TH'], [sg, 'sg@example.org', 'SG']]) {
    const r = await central('POST', '/api/users', { name: email, email, role: 'country', country });
    assert.equal((await who('POST', '/api/auth/login', { email, password: r.data.password })).status, 200);
  }
  const s = await state(central); skills = s.skills; mid = s.meetings[0].id;
  assert.equal(s.settings.sectors.length, 6);
  assert.ok(s.settings.sectors.includes('Transportation and Logistics'));
  assert.equal(sk('Cloud Computing').sector, 'Information and Communication Technology');
  assert.equal((await central('PUT', `/api/meetings/${mid}`, { status: 'live', attendanceOpen: true })).status, 200);
  for (const who of [ph, vn, th]) assert.equal((await who('POST', `/api/meetings/${mid}/checkin`, { delegate: 'Rep' })).status, 200);
});

test('only Central assigns sectors, and only to known sectors', async () => {
  const id = sk('Welding').id;
  assert.equal((await ph('PUT', '/api/settings/sectors', { skills: { [id]: 'Transportation and Logistics' } })).status, 403);
  assert.equal((await central('PUT', '/api/settings/sectors', { skills: { [id]: 'Aviation' } })).status, 400);
  assert.equal((await central('PUT', '/api/settings/sectors', { skills: { [id]: 'Transportation and Logistics' } })).status, 200);
  assert.equal((await state(central)).skills.find((s) => s.id === id).sector, 'Transportation and Logistics');
  assert.equal((await central('PUT', '/api/settings/sectors', { skills: { [id]: 'Manufacturing and Engineering Technology' } })).status, 200);
});

test('the round lists skills sector by sector, A to Z', async () => {
  const r = await central('POST', `/api/meetings/${mid}/agenda`, { kind: 'registration' });
  assert.equal(r.status, 200); rid = r.data.id;
  const it = await roundItem(central);
  assert.equal(it.kind, 'registration'); assert.equal(it.choiceSet, 'none');
  const names = it.queue.map((id) => sk2(id));
  function sk2(id) { return skills.find((s) => s.id === id).name; }
  assert.deepEqual(names.slice(0, 3), ['Electrical Installations', 'Plumbing and Heating', 'Refrigeration and Air Conditioning']);
  assert.equal(names.at(-1), 'Restaurant Service');
  assert.deepEqual(names.slice(names.indexOf('Industry 4.0'), names.indexOf('Industry 4.0') + 5), ['Industry 4.0', 'Mechanical Engineering CAD', 'Mechatronics', 'Mobile Robotics', 'Welding']);
});

test('countries answer only the skill in hand, within the limits', async () => {
  const cloud = sk('Cloud Computing').id, mech = sk('Mechatronics').id, url = `/api/meetings/${mid}/agenda/${rid}`;
  assert.equal((await vn('POST', `${url}/answer`, { skillId: cloud, join: true, count: 1 })).status, 409, 'not open yet');
  assert.equal((await ph('POST', `${url}/round`, { action: 'open', skillId: cloud })).status, 403);
  assert.equal((await central('POST', `${url}/round`, { action: 'open', skillId: cloud })).status, 200);
  assert.equal((await vn('POST', `${url}/answer`, { skillId: cloud, join: true, count: 3 })).status, 400);
  assert.equal((await vn('POST', `${url}/answer`, { skillId: cloud, join: true, count: 0 })).status, 400);
  assert.equal((await vn('POST', `${url}/answer`, { skillId: cloud, join: true, count: 2 })).status, 200);
  assert.equal((await sg('POST', `${url}/answer`, { skillId: cloud, join: true, count: 1 })).status, 409, 'SG is absent');
  assert.equal((await sg('POST', `${url}/answer`, { skillId: cloud, join: false })).status, 409);
  assert.equal((await ph('POST', `${url}/answer`, { skillId: cloud, join: false })).status, 200);
  assert.equal((await central('POST', `${url}/answer`, { country: 'TH', skillId: cloud, join: true, count: 1 })).status, 200, 'Central records for a present country');
  // a country sees its own answer, not others'
  const mine = (await roundItem(vn)).rounds[cloud];
  assert.deepEqual([mine.mine.join, mine.mine.count, mine.answered, mine.total], [true, 2, 3, null]);
  assert.equal((await central('POST', `${url}/round`, { action: 'open', skillId: mech })).status, 200);
  assert.equal((await vn('POST', `${url}/answer`, { skillId: cloud, join: true, count: 1 })).status, 409, 'skill closed');
  assert.equal((await th('POST', `${url}/answer`, { skillId: mech, join: true, count: 2 })).status, 400, 'team: 1 team only');
  assert.equal((await th('POST', `${url}/answer`, { skillId: mech, join: true })).status, 200, 'host answers its own skill');
  assert.equal((await vn('POST', `${url}/answer`, { skillId: mech, join: true, count: 1 })).status, 200);
  assert.equal((await roundItem(vn)).rounds[cloud].total.competitors, 3);
  const c = await roundItem(central);
  assert.deepEqual(c.summary[mech], { joining: 2, notJoining: 0, entries: 2, competitors: 4, counted: 4, class: 'TBD' }); // default rule: 5 from 3
});

test('after every skill is called, the members adopt the results; then all entries are created at once, counting earlier entries, and locks the round', async () => {
  const url = `/api/meetings/${mid}/agenda/${rid}`, cloud = sk('Cloud Computing').id;
  // VN already registered one Cloud Computing entry in the Entries tab (Provisional kept open for the test)
  assert.equal((await central('PUT', '/api/settings', { windowStart: '', windowEnd: '', hostCountries: ['SG', 'TH', 'PH'],
    registration: { Interest: { open: '2000-01-01', close: '2000-01-02' }, Provisional: { open: '2000-01-03', close: '2099-12-31' }, Definitive: { open: '', close: '' } },
    minParticipation: { competitors: 3, countries: 2, teamAs: 'team' } })).status, 200);
  assert.equal((await vn('POST', '/api/entries', { skillId: cloud })).status, 200);
  assert.equal((await central('POST', `${url}/confirm`)).status, 409, 'a skill is still open');
  assert.equal((await central('POST', `${url}/round`, { action: 'close' })).status, 200);
  assert.equal((await vn('POST', `${url}/confirm`)).status, 403);
  assert.equal((await central('POST', `${url}/confirm`)).status, 409, 'not adopted yet');
  // the general rule: 3 competitors from 2 countries here, a team counting as one
  const mech = sk('Mechatronics').id;
  let sum = (await roundItem(central)).summary;
  assert.deepEqual([sum[cloud].counted, sum[cloud].class], [3, 'Official']); // VN 2 + TH 1
  assert.deepEqual([sum[mech].counted, sum[mech].class], [2, 'TBD']);      // 2 teams
  const rules = (await state(central)).settings.registration;
  const bad = await central('PUT', '/api/settings', { windowStart: '', windowEnd: '', hostCountries: ['SG', 'TH', 'PH'], registration: rules, minParticipation: { competitors: 3, countries: 12 } });
  assert.equal(bad.status, 400);
  assert.equal((await central('POST', `${url}/adoption`)).status, 409, 'skills still to call');
  // call the remaining skills without answers
  for (let i = 0; i < 20; i++) { const r = await central('POST', `${url}/round`, { action: 'next' }); if (!r.data.current) break; }
  assert.equal((await ph('POST', `${url}/adoption`)).status, 403);
  const ad = await central('POST', `${url}/adoption`);
  assert.equal(ad.status, 200);
  assert.equal((await central('POST', `${url}/adoption`)).status, 409, 'only once');
  assert.equal((await central('POST', `${url}/round`, { action: 'open', skillId: cloud })).status, 409, 'round frozen during adoption');
  const m1 = await meeting(central), adi = m1.agenda.findIndex((a) => a.id === ad.data.id);
  assert.equal(m1.agenda[adi - 1].id, rid, 'adoption item follows the round');
  assert.equal(m1.agenda[adi].options.yes, 'Adopt');
  assert.match(m1.agenda[adi].description, /1 Official Skill and 16 skills TBD/);
  // every member sees all answers with the adoption item
  const seen = (await meeting(sg)).agenda;
  const aurl = `/api/meetings/${mid}/agenda/${ad.data.id}`;
  assert.equal((await central('POST', `${aurl}/status`, { status: 'open' })).status, 200);
  const adSg = (await meeting(sg)).agenda.find((a) => a.id === ad.data.id);
  assert.ok(seen); assert.equal(adSg.results.answers[cloud].VN.count, 2);
  for (const who of [ph, vn, th]) assert.equal((await who('POST', `${aurl}/vote`, { choice: 'yes' })).status, 200);
  assert.equal((await central('POST', `${aurl}/status`, { status: 'closed' })).status, 200);
  assert.equal((await central('POST', `${url}/confirm`)).status, 409, 'decision not recorded');
  assert.equal((await central('POST', `${aurl}/decision`, { decision: 'approved' })).status, 200);
  const r = await central('POST', `${url}/confirm`);
  assert.equal(r.status, 200);
  const skillsAfter = (await state(central)).skills;
  assert.equal(skillsAfter.find((x) => x.id === cloud).status, 'Official');
  assert.equal(skillsAfter.find((x) => x.name === 'Mechatronics').status, 'TBD');
  assert.equal(skillsAfter.find((x) => x.name === 'Welding').status, 'TBD', 'no participants');
  assert.equal(r.data.created, 4); // VN cloud +1 (has 1), TH cloud 1, TH mech 1, VN mech 1
  const entries = (await state(central)).entries;
  assert.equal(entries.filter((e) => e.skillId === cloud && e.country === 'VN').length, 2);
  assert.equal(entries.filter((e) => e.skillId === cloud && e.country === 'PH').length, 0);
  assert.ok(entries.filter((e) => e.source).every((e) => e.stage === 'Provisional' && e.decision === 'Pending'));
  assert.equal((await central('POST', `${url}/confirm`)).status, 409);
  assert.equal((await central('POST', `${url}/round`, { action: 'next' })).status, 409);
  assert.equal((await central('DELETE', url)).status, 409);
  const csv = await central('GET', `/api/export/meeting-${mid}.csv`);
  assert.match(csv.data, /Cloud Computing.*Viet Nam.*Join: 2 competitors/);
  assert.match(csv.data, /Mechatronics.*Thailand.*Join: 1 team/);
});

test('after confirmation, late changes: a country asks, the Chair agrees and it applies at once (no members vote)', async () => {
  const url = `/api/meetings/${mid}/agenda/${rid}`, cloud = sk('Cloud Computing').id, mech = sk('Mechatronics').id;
  const active = async (skillId, c) => (await state(central)).entries.filter((e) => e.skillId === skillId && e.country === c && e.decision !== 'Withdrawn').length;
  // asking: present countries only, within the limits, and only for a real change
  assert.equal((await sg('POST', `${url}/late`, { action: 'request', skillId: cloud, join: true, count: 1 })).status, 409, 'SG is not present');
  assert.equal((await ph('POST', `${url}/late`, { action: 'request', skillId: cloud, join: true, count: 3 })).status, 400);
  assert.equal((await vn('POST', `${url}/late`, { action: 'request', skillId: cloud, join: true, count: 2 })).status, 409, 'no change');
  assert.equal((await ph('POST', `${url}/late`, { action: 'request', skillId: cloud, join: true, count: 1, reason: 'Competitor confirmed this morning' })).status, 200);
  assert.equal((await th('POST', `${url}/late`, { action: 'request', skillId: cloud, join: false })).status, 200);
  assert.equal((await ph('POST', `${url}/late`, { action: 'request', skillId: mech, join: true })).status, 200);
  // a country sees only its own requests
  const mPh = await meeting(ph);
  assert.equal(mPh.late.item, rid);
  assert.deepEqual(mPh.late.changes.map((x) => x.status), ['requested', 'requested']);
  assert.equal(mPh.late.mine[cloud].join, false, 'PH answered not joining in the round');
  let it = await roundItem(central);
  assert.equal(it.late.length, 3);
  const id = (c, s) => it.late.find((x) => x.country === c && x.skillId === s).id;
  // effect on the skill: Mechatronics goes from 2 teams (TBD) to 3 teams from 3 countries (Official)
  const m3 = it.late.find((x) => x.skillId === mech).effect;
  assert.deepEqual([m3.before.class, m3.after.class], ['TBD', 'Official']);
  assert.equal((await ph('POST', `${url}/late`, { action: 'agree', id: id('PH', cloud) })).status, 403);
  const agendaBefore = (await meeting(central)).agenda.length;
  // the Chair agrees: each change applies at once
  assert.equal(await active(cloud, 'TH'), 1);
  let r = await central('POST', `${url}/late`, { action: 'agree', id: id('PH', cloud) });
  assert.equal(r.status, 200); assert.deepEqual([r.data.applied.created, r.data.applied.withdrawn], [1, 0]);
  assert.equal(await active(cloud, 'PH'), 1);
  r = await central('POST', `${url}/late`, { action: 'agree', id: id('TH', cloud) });
  assert.deepEqual([r.data.applied.created, r.data.applied.withdrawn], [0, 1]);
  assert.equal(await active(cloud, 'TH'), 0);
  r = await central('POST', `${url}/late`, { action: 'agree', id: id('PH', mech) });
  assert.equal(r.data.applied.status, 'Official');
  assert.equal(await active(mech, 'PH'), 1);
  assert.equal((await central('POST', `${url}/late`, { action: 'agree', id: id('PH', mech) })).status, 409, 'only once');
  assert.equal((await central('POST', `${url}/late`, { action: 'decline', id: id('PH', mech) })).status, 409, 'already applied');
  const after = (await state(central)).skills;
  assert.equal(after.find((x) => x.id === mech).status, 'Official');
  assert.equal(after.find((x) => x.id === cloud).status, 'Official'); // VN 2 + PH 1 from 2 countries
  assert.equal((await meeting(central)).agenda.length, agendaBefore, 'no adoption item');
  // a country can withdraw its own request before the Chair decides; a declined one leaves the entries alone
  assert.equal((await vn('POST', `${url}/late`, { action: 'request', skillId: mech, join: false })).status, 200);
  it = await roundItem(central);
  assert.equal((await vn('POST', `${url}/late`, { action: 'cancel', id: id('VN', mech) })).status, 200);
  assert.equal((await vn('POST', `${url}/late`, { action: 'request', skillId: mech, join: false })).status, 200);
  it = await roundItem(central);
  const vnMech = await active(mech, 'VN');
  assert.equal((await central('POST', `${url}/late`, { action: 'decline', id: id('VN', mech) })).status, 200);
  assert.equal(await active(mech, 'VN'), vnMech);
  assert.equal((await vn('POST', `${url}/late`, { action: 'cancel', id: id('VN', mech) })).status, 409, 'decided');
  // Central records a change for a present country: applied at once
  r = await central('POST', `${url}/late`, { action: 'request', country: 'TH', skillId: cloud, join: true, count: 2 });
  assert.equal(r.status, 200); assert.equal(r.data.applied.created, 2);
  assert.equal(await active(cloud, 'TH'), 2);
  assert.equal((await central('POST', `${url}/late`, { action: 'request', country: 'TH', skillId: cloud, join: false })).data.applied.withdrawn, 2);
  // every table follows the applied late changes: the console's answers and summary...
  const now = await roundItem(central), ca = now.rounds[cloud].answers;
  assert.deepEqual([ca.PH.join, ca.PH.count, ca.PH.late.adopted.join], [true, 1, false]);
  assert.deepEqual([ca.TH.join, ca.TH.late.adopted.count], [false, 1]);
  assert.ok(!ca.VN.late, 'unchanged answers are not marked');
  assert.equal(now.rounds[mech].answers.PH.late.adopted, null, 'no answer in the round');
  assert.deepEqual([now.summary[cloud].joining, now.summary[cloud].entries], [2, 3]);
  assert.equal(now.summary[mech].class, 'Official');
  assert.ok(now.lateApplied >= 5);
  // ...and the countries' screens
  const phRound = await roundItem(ph);
  assert.equal(phRound.rounds[cloud].mine.join, true); assert.equal(phRound.rounds[cloud].total.entries, 3);
  // the adoption ballot keeps the adopted record
  assert.equal((await central('PUT', `/api/meetings/${mid}`, { settings: { showAgenda: true } })).status, 200);
  const ballot = (await meeting(sg)).agenda.find((a) => a.adoptionOf === rid);
  assert.equal(ballot.results.answers[cloud].PH.join, false);
  assert.deepEqual((await meeting(ph)).late.mine[cloud], { join: true, count: 1 });
  const csv = await central('GET', `/api/export/meeting-${mid}.csv`);
  assert.match(csv.data, /late change · SG Cloud Computing.*applied.*Thailand.*1 competitor → not joining/);
  assert.match(csv.data, /Cloud Computing.*Philippines.*Join: 1 competitor \(late change; adopted: Not joining\)/);
  assert.match(csv.data, /Cloud Computing.*Thailand.*Not joining \(late change; adopted: Join: 1 competitor\)/);
});

test('copying the agenda to a new meeting: the round starts fresh and its adoption item is left out', async () => {
  const src = await meeting(central);
  assert.ok(src.agenda.some((a) => a.adoptionOf));
  const r = await central('POST', '/api/meetings', { title: 'Next meeting', copyFrom: mid });
  assert.equal(r.status, 200);
  const m2 = (await state(central)).meetings.find((m) => m.id === r.data.id);
  assert.equal(m2.agenda.length, src.agenda.filter((a) => !a.adoptionOf).length);
  assert.ok(!m2.agenda.some((a) => a.adoptionOf));
  const round = m2.agenda.find((a) => a.kind === 'registration');
  assert.ok(round); assert.notEqual(round.id, rid);
  assert.ok(!round.confirmed); assert.equal(round.current, null); assert.deepEqual(round.late, []);
  assert.ok(round.queue.length > 0);
  assert.ok(Object.values(round.rounds).every((x) => !Object.keys(x.answers || {}).length), 'no answers copied');
  assert.equal((await central('DELETE', `/api/meetings/${r.data.id}`)).status, 200);
});

test('resetting a meeting with a confirmed round: answers, adoption item and late changes go, and what it wrote to the registry is taken back', async () => {
  const s0 = await state(central), m0 = await meeting(central);
  const made = s0.entries.filter((e) => e.source && e.source.meeting === mid);
  assert.ok(made.length > 0, 'the round created entries');
  assert.ok(s0.skills.some((x) => ['Official', 'TBD'].includes(x.status)), 'the round set skill statuses');
  assert.match(m0.records.effects, /entr/);
  assert.equal((await central('PUT', `/api/meetings/${mid}`, { status: 'closed' })).status, 200);
  const r = await central('POST', `/api/meetings/${mid}/reset`, { confirm: m0.title });
  assert.equal(r.status, 200); assert.ok(r.data.removed >= 1);
  const m = await meeting(central), round = m.agenda.find((a) => a.id === rid);
  assert.ok(round, 'the round keeps its place and id');
  assert.ok(!round.confirmed); assert.deepEqual(round.late, []); assert.ok(!round.adoptionId);
  assert.ok(Object.values(round.rounds).every((x) => x.status === 'pending' && !Object.keys(x.answers).length));
  assert.ok(!m.agenda.some((a) => a.adoptionOf));
  const s1 = await state(central);
  assert.equal(s1.entries.length, s0.entries.length - made.length, 'the entries the meeting created are deleted');
  assert.ok(!s1.entries.some((e) => e.source && e.source.meeting === mid));
  assert.ok(!s1.entries.some((e) => /Late change at/.test(e.notes || '')), 'entries withdrawn by a late change are put back');
  assert.ok(!s1.skills.some((x) => ['Official', 'TBD'].includes(x.status)), 'skill statuses go back to what they were');
  assert.equal(m.records.effects, '', 'nothing left in the registry');
  assert.match(r.data.undone, /entr/);
});
