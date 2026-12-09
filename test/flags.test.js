'use strict';
// End-to-end checks of the country flag and representative rules (meeting projector). Run with: npm test
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

let proc, base, dataDir;

before(async () => {
  dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ws27-flag-'));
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


const central = client(), ph = client();
const PNG = Buffer.from('89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000d49444154789c63f8cfc0f01f0005000201a5b2b1e40000000049454e44ae426082', 'hex');
const SVG = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 3 2"><rect width="3" height="1" fill="#0038a8"/><rect y="1" width="3" height="1" fill="#ce1126"/></svg>';

test('setup', async () => {
  assert.equal((await central('POST', '/api/auth/login', { email: 'central@example.org', password: 'central-pass-123' })).status, 200);
  const r = await central('POST', '/api/users', { name: 'ph', email: 'ph@example.org', role: 'country', country: 'PH' });
  assert.equal((await ph('POST', '/api/auth/login', { email: 'ph@example.org', password: r.data.password })).status, 200);
});

test('central uploads, replaces and removes a flag; countries cannot', async () => {
  assert.equal((await ph('POST', '/api/flags/PH', undefined, { body: PNG, type: 'image/png' })).status, 403);
  assert.equal((await central('POST', '/api/flags/XX', undefined, { body: PNG, type: 'image/png' })).status, 404);
  assert.equal((await central('POST', '/api/flags/PH', undefined, { body: Buffer.from('not a png'), type: 'image/png' })).status, 415);
  assert.equal((await central('POST', '/api/flags/PH', undefined, { body: PNG, type: 'application/pdf' })).status, 415);
  const up = await central('POST', '/api/flags/PH', undefined, { body: PNG, type: 'image/png' });
  assert.equal(up.status, 200);
  const st = (await central('GET', '/api/state')).data.settings;
  assert.equal(st.flags.PH.id, up.data.id);
  const g = await fetch(`${base}/api/flags/PH`);
  assert.equal(g.status, 200); assert.equal(g.headers.get('content-type'), 'image/png');
  assert.match(g.headers.get('content-security-policy'), /sandbox/);
  // replacing removes the old file
  const up2 = await central('POST', '/api/flags/PH', undefined, { body: SVG, type: 'image/svg+xml' });
  assert.equal(up2.status, 200);
  assert.ok(!fs.readdirSync(path.join(dataDir, 'uploads')).includes(up.data.id));
  assert.equal((await fetch(`${base}/api/flags/PH`)).headers.get('content-type'), 'image/svg+xml');
  assert.equal((await ph('DELETE', '/api/flags/PH')).status, 403);
  assert.equal((await central('DELETE', '/api/flags/PH')).status, 200);
  assert.equal((await fetch(`${base}/api/flags/PH`)).status, 404);
});

test('an SVG with script or event handlers is refused', async () => {
  for (const bad of ['<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>', '<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)"></svg>', '<html><body>hi</body></html>'])
    assert.equal((await central('POST', '/api/flags/TH', undefined, { body: bad, type: 'image/svg+xml' })).status, 415);
});

test('representative name and position: from check-in and from central', async () => {
  const mid = (await central('GET', '/api/state')).data.meetings[0].id;
  assert.equal((await central('PUT', `/api/meetings/${mid}`, { status: 'live', attendanceOpen: true })).status, 200);
  assert.equal((await ph('POST', `/api/meetings/${mid}/checkin`, { delegate: 'Juan dela Cruz', position: 'Official Delegate' })).status, 200);
  let at = (await central('GET', '/api/state')).data.meetings[0].attendance.PH;
  assert.equal(at.delegate, 'Juan dela Cruz'); assert.equal(at.position, 'Official Delegate');
  assert.equal((await central('POST', `/api/meetings/${mid}/attendance/SG`, { present: true, delegate: 'Tan Wei', position: 'Technical Delegate' })).status, 200);
  at = (await central('GET', '/api/state')).data.meetings[0].attendance.SG;
  assert.equal(at.position, 'Technical Delegate');
  const csv = await central('GET', `/api/export/meeting-${mid}.csv`);
  assert.match(csv.data, /Representative,Position/);
});
