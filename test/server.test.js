import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import os from 'node:os';
import fs from 'node:fs';
import path from 'node:path';

const PORT = 3977, base = `http://127.0.0.1:${PORT}`;
const save = path.join(os.tmpdir(), `skyline-test-${process.pid}.json`);
const boot = async () => {
  const p = spawn(process.execPath, ['server.js'], { cwd: path.join(import.meta.dirname ?? new URL('.', import.meta.url).pathname, '..'), env: { ...process.env, PORT, SKYLINE_SAVE: save, SKYLINE_FAST: '1', SKYLINE_TIMER: '0.002' } });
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

test('a player who never answers does not stop the game, and a lost player can be replaced', async () => {
  const srv = await boot();
  try {
    const { code } = await look();
    const a = (await post('join', { name: 'Al', code })).token, b = (await post('join', { name: 'Bea', code })).token;
    for (let i = 0; i < 2; i++) await post('addBot');
    await post('start');
    await post('takeOver', { seat: 1, on: true });
    assert.match((await post('act', { token: b, version: (await look()).version, action: { t: 'end' } })).error, /computer is playing/);
    // Al only ends turns and picks whatever he is forced to. He ignores every offer, bid, tax question and audit.
    const { botMove } = await import('../src/bot.js');
    for (let i = 0; i < 4000; i++) {
      const v = await look(a);
      if (v.game.over) {
        assert.ok(v.game.over.final.length === 4);
        await post('newGame', { keep: true });
        const n = await look(b);
        assert.equal(n.started, false); assert.equal(n.you, 1); assert.equal(n.seats[1].bot, null); assert.equal(n.code, code);
        return;
      }
      if (v.game.waiting.includes(0) && !v.game.offer && ['place', 'turn', 'hard', 'debt'].includes(v.game.phase)) await post('act', { token: a, version: v.version, action: v.game.phase === 'turn' ? { t: 'end' } : botMove(v.game) });
      else await new Promise((r) => setTimeout(r, 15));
    }
    assert.fail('the game did not finish');
  } finally { srv.kill(); fs.rmSync(save, { force: true }); }
});
