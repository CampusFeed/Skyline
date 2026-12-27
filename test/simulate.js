// Plays full games between computer players and reports how balanced the careers are.
import { createGame, act, view, waiting } from '../src/rules.js';
import { botMove } from '../src/bot.js';
import { CONFIG as C, CAREERS } from '../config.js';

export function check(s) {
  for (let p = 0; p < s.n; p++) {
    if (!(s.cash[p] >= 0) || !Number.isInteger(s.cash[p])) throw new Error(`bad cash ${s.cash[p]}`);
    const used = [0, 0, 0, 0];
    for (const t of s.tiles) for (const f of t.floors) if (f.owner === p && !f.marked) used[f.type]++;
    C.pieces.forEach((k, y) => { if (used[y] + s.pieces[p][y] !== k) throw new Error('piece count is off'); });
    if (s.shares[p].some((x) => x < 0)) throw new Error('negative shares');
  }
  for (const t of s.tiles) {
    if (t.floors.length > C.floorsPerBuilding) throw new Error('too tall');
    if (t.floors.length && t.floors[0].owner !== t.owner) throw new Error('owner mismatch');
    let size = t.size;
    for (const f of t.floors) { if (f.cells.length > size) throw new Error('floor does not fit'); size = f.cells.length; if (f.type === 0 && f.biz) throw new Error('business in apartments'); }
  }
  if (s.supply.some((x) => x < 0)) throw new Error('negative supply');
}

export function playGame(n, seed, level = 'normal') {
  let s = createGame(Array.from({ length: n }, (_, i) => 'P' + (i + 1)), seed);
  const start = [...s.career];
  let steps = 0;
  while (s.phase !== 'over') {
    const w = waiting(s);
    if (!w.length) throw new Error('stuck in ' + s.phase);
    const p = w[0];
    s = act(s, p, botMove(view(s, p), level));
    check(s);
    if (++steps > 5000) throw new Error('game never ends');
  }
  return { s, start, steps };
}

if (process.argv[1]?.endsWith('simulate.js')) {
  const games = +process.argv[2] || 200;
  for (const n of [6, 5, 4, 3]) {
    const win = Array(6).fill(0), seen = Array(6).fill(0);
    let rounds = 0, timeouts = 0, deals = 0;
    for (let g = 0; g < games; g++) {
      const { s, start } = playGame(n, g * 7919 + n);
      start.forEach((c) => seen[c]++); win[start[s.over.winner]]++;
      rounds += s.round; timeouts += s.over.caller == null;
    }
    console.log(`\n${n} players, ${games} games. Average length ${(rounds / games).toFixed(1)} rounds, ${Math.round(100 * timeouts / games)}% reached the round limit. Even would be ${Math.round(100 / n)}%.`);
    CAREERS.forEach((c, i) => console.log(`  ${c.padEnd(13)} won ${Math.round(100 * win[i] / Math.max(1, seen[i]))}% of its games`));
  }
}
