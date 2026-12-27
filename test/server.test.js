import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import os from 'node:os';
import fs from 'node:fs';
import path from 'node:path';

const PORT = 3977, base = `http://127.0.0.1:${PORT}`;
const save = path.join(os.tmpdir(), `skyline-test-${process.pid}.json`);
const boot = async () => {
  const p = spawn(process.execPath, ['server.js'], { cwd: path.join(import.meta.dirname ?? new URL('.', import.meta.url).pathname, '..'), env: { ...process.env, PORT, SKYLINE_SAVE: save, SKYLINE_FAST: '1' } });
  await new Promise((r) => p.stdout.on('data', (d) => /Ctrl/.test(d) && r()));
  return p;
};
const post = async (name, body, headers = { 'Content-Type': 'application/json' }) => { const r = await fetch(`${base}/api/${name}`, { method: 'POST', headers, body: JSON.stringify(body || {}) }); return { status: r.status, ...(await r.json()) }; };
const look = async (token) => {
  const c = new AbortController(), r = await fetch(`${base}/events${token ? '?token=' + token : ''}`, { signal: c.signal });
  const rd = r.body.getReader(); let t = '';
  while (!/\n\n/.test(t)) t += new TextDecoder().decode((await rd.read()).value);
  c.abort(); return JSON.parse(t.slice(t.indexOf('data: ') + 6, t.indexOf('\n\n')));
};

test('join, play, double taps, restart and rejoin', async () => {
  let srv = await boot();
  try {
    const { code } = await look();
    assert.match((await post('join', { name: 'Al', code: 'zzzz' })).error, /room code/);
    const a = (await post('join', { name: 'Al', code })).token, b = (await post('join', { name: 'Bea', code: code.toLowerCase() })).token;
    assert.match((await post('join', { name: 'al', code })).error, /already has that name/);
    assert.match((await post('start')).error, /at least 3/);
    await post('addBot', { level: 'normal' });
    assert.equal((await post('start')).status, 200);
    assert.equal((await post('join', { name: 'Late', code })).status, 400);
    const v = await look(a);
    assert.equal(v.you, 0); assert.equal(v.game.me.cash, 20); assert.ok(!JSON.stringify(v).includes(b));
    const pub = await look();
    assert.equal(pub.game.me, undefined); assert.ok(!JSON.stringify(pub).includes(a));
    assert.match((await post('act', { token: a, version: -1, action: { t: 'end' } })).error, /just changed/);
    assert.match((await post('act', { token: 'nope', version: 1, action: {} })).error, /Join/);
    assert.equal((await fetch(`${base}/..%2fserver.js`)).status, 404);
    assert.equal((await post('start', {}, { 'Content-Type': 'text/plain' })).status, 400);
    srv.kill(); await new Promise((r) => srv.on('exit', r));
    srv = await boot();
    const back = await look(a);
    assert.equal(back.started, true); assert.equal(back.you, 0); assert.equal(back.code, code);
    assert.equal((await post('join', { name: 'x', code, token: a })).token, a);
  } finally { srv.kill(); fs.rmSync(save, { force: true }); }
});
