// A second set of money calculations, written from RULES.md with its own numbers.
// It never uses the game's own pricing code. Every move in every game is compared with it.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createGame, act, view, waiting, RuleError } from '../src/rules.js';
import { botMove } from '../src/bot.js';
import { check } from './simulate.js';

const FLOOR = { bank: [2, 4, 6, 8], career: [1, 3, 5, 6], own: [1, 2, 4, 5] };
const ITEM = { biz: [7, 6, 4], license: [4, 3, 0], broker: [2, 1, 0], sale: [3, 2, 0], tax: [3, 2, 0] };
const JOB = { floor: 0, tax: 1, broker: 2, sale: 3, biz: 4, license: 5 };

const value = (s, sec) => 2 + 2 * s.tiles.filter((t) => t.sector === sec && t.floors.length === 4).length;
const has = (s, job) => s.career.indexOf(job);

// Takes the cost of a service from the buyer and gives the career player their share.
function service(s, cash, buyer, what, level = 0) {
  const [bank, career, own] = what === 'floor' ? [FLOOR.bank[level], FLOOR.career[level], FLOOR.own[level]] : ITEM[what];
  const j = has(s, JOB[what]);
  if (j === buyer) { cash[buyer] -= own; return; }
  if (j === -1) { cash[buyer] -= career; return; }
  if (s.refuse[j][buyer]) { cash[buyer] -= bank; return; }
  cash[buyer] -= career; cash[j] += career - own;
}
function land(s, cash, p, t) {
  const full = t.size === 3 ? 6 : 4, r = has(s, 3);
  cash[p] -= r === p ? full / 2 : full;
  if (r >= 0 && r !== p) cash[r] += { 6: 0, 5: 1, 4: 2, 3: 2 }[s.n];
}
function toll(s, cash, p, t) {
  for (let o = 0; o < s.n; o++) if (o !== p && s.tiles.filter((x) => x.sector === t.sector && x.floors.length && x.floors[0].owner === o).length >= 2) { cash[p] -= 2; cash[o] += 2; }
}
function paycheck(s, cash, p) {
  let sum = Math.floor(s.shares[p].reduce((a, b) => a + b) / 2);
  for (const t of s.tiles) if (t.floors.length === 4) for (const f of t.floors) {
    if (f.owner === p && (f.type === 0 || f.biz)) sum += f.type === 2 ? 3 : 2;
    if (f.biz && f.biz.owner === p && s.slump !== t.sector) sum += f.type === 1 ? 4 : 3;
  }
  sum = Math.max(3, sum);
  if (s.career[p] === 1) sum += Math.min(5, Math.floor(cash[p] / 5));
  return sum;
}

// What everyone's cash should be right after this move, before any end-of-round steps.
function afterMove(s, p, a) {
  const cash = [...s.cash], t = s.tiles[a.tile];
  if (s.phase === 'turn' && s.offer) {
    const o = s.offer;
    if (a.t !== 'answer' || !a.yes) return cash;
    if (o.kind === 'career') { cash[o.from] -= 5 + o.price; cash[o.to] += o.price; return cash; }
    const seller = o.kind === 'sell' ? o.from : o.to, buyer = o.kind === 'sell' ? o.to : o.from;
    cash[buyer] -= o.price; cash[seller] += o.price;
    if (s.career[seller] !== 3 && s.career[buyer] !== 3) service(s, cash, buyer, 'sale');
    return cash;
  }
  switch (a.t) {
    case 'land': land(s, cash, p, t); break;
    case 'build': {
      const h = t.floors.length;
      if (t.owner == null) land(s, cash, p, t);
      service(s, cash, p, 'floor', h);
      if (h && t.floors[0].owner !== p) { cash[p] -= 2; cash[t.floors[0].owner] += 2; }
      toll(s, cash, p, t);
      if (h === 2 && s.career[p] === 4) cash[p] += s.n >= 5 ? 3 : 5;
      break;
    }
    case 'open': service(s, cash, p, 'biz'); toll(s, cash, p, t); if (a.license) service(s, cash, p, 'license'); break;
    case 'buyStock': cash[p] -= a.n * value(s, a.sector); service(s, cash, p, 'broker'); break;
    case 'sellStock': cash[p] += a.n * value(s, a.sector) / (s.career[p] === 2 ? 1 : 2); break;
    case 'career': cash[p] -= 5; break;
    case 'tax': if (a.halve) service(s, cash, p, 'tax'); break;
    case 'hardCash': cash[p] -= 8; break;
    default:
  }
  if (s.phase === 'hardOffer' && a.yes) { const c = s.ask.floor + 1; cash[p] -= c; cash[s.ask.p] += c; }
  return cash;
}

// Compares the game with the second calculation. Returns what kind of step was compared.
function compare(s, p, a, r) {
  const cash = afterMove(s, p, a);
  const label = () => `move ${JSON.stringify(a)} by ${p} in ${s.phase}, careers ${s.career}, before ${s.cash}, expected ${cash}, got ${r.cash}`;
  if (r.phase === 'over') return 'end';
  const newTurn = r.phase === 'turn' && (r.turn !== s.turn || r.round !== s.round || s.phase !== 'turn');
  const bidding = ['debt', 'bid'].includes(s.phase) || ['debt', 'bid'].includes(r.phase);
  if (bidding) {
    // While a player is selling to pay a bill, money only moves between players. The bank gets nothing yet.
    const same = s.ask && r.ask && s.ask.p === r.ask.p && s.ask.why === r.ask.why && s.ask.owe === r.ask.owe && ['debt', 'bid'].includes(s.phase) && ['debt', 'bid'].includes(r.phase);
    if (same) assert.equal(r.cash.reduce((x, y) => x + y), s.cash.reduce((x, y) => x + y), 'forced sale ' + label());
    return same ? 'forcedSale' : 'debt';
  }
  if (!newTurn && r.phase === s.phase) { assert.deepEqual(r.cash, cash, label()); return 'move'; }

  const roundOver = s.phase === 'turn' && r.round === s.round && r.phase !== 'turn' || (s.phase === 'turn' && r.round !== s.round);
  if (roundOver) {
    for (let i = 0; i < s.n; i++) cash[i] -= r.tiles.reduce((n, t) => n + t.floors.filter((f) => f.biz && f.biz.owner === i && !f.biz.licensed).length, 0);
    if (cash.some((c) => c < 0)) return 'debt'; // someone had to sell; checked in settle()
    const c = s.market[0];
    if (c.k === 'boom') {
      for (const t of r.tiles) if (t.sector === c.sector && t.floors.length === 4) for (const f of t.floors) { cash[f.owner] += f.type === 3 && f.biz ? 5 : 1; if (f.biz) cash[f.biz.owner] += 1; }
      for (let i = 0; i < s.n; i++) cash[i] += r.shares[i][c.sector] * value(r, c.sector) / 2;
    }
    if (c.k === 'tax' && r.phase !== 'tax') for (let i = 0; i < s.n; i++) cash[i] -= bill(s, i, r.career);
    if (cash.some((c) => c < 0)) return 'debt';
  }
  if (s.phase === 'tax' && r.phase !== 'tax') {
    for (let i = 0; i < s.n; i++) cash[i] -= owes(s, i, p, a);
    if (cash.some((c) => c < 0)) return 'debt';
  }
  if (s.phase === 'audit' && r.phase !== 'audit') {
    const calls = [...s.ask.calls, ...(a.call ? [p] : [])];
    for (const i of calls) cash[i] -= Math.min(5, cash[i]);
  }
  if (newTurn && r.round > 1) { const inc = paycheck(r, cash, r.cur); assert.equal(r.lastPay[r.cur], inc, 'paycheck ' + label()); cash[r.cur] += inc; }
  assert.deepEqual(r.cash, cash, label());
  return roundOver ? 'round' : newTurn ? 'turn' : 'step';
}
const bill = (s, i, career) => { const half = Math.floor(s.lastPay[i] / 2); return career[i] === 1 ? Math.floor(half / 2) : half; };
const helped = new Set();
function owes(s, i, p, a) {
  const b = Math.floor(s.lastPay[i] / 2);
  if (s.career[i] === 1) return Math.floor(b / 2);
  return helped.has(i) || (i === p && a.halve) ? Math.floor(b / 2) : b;
}

// Moves a person might try: anything the phone offers, plus things it would never send.
function randomMove(v) {
  const R = Math.random, pick = (x) => x[Math.floor(R() * x.length)], me = v.me.p;
  const any = () => Math.floor(R() * 7) - 1;
  if (R() < 0.12) return pick([{ t: 'build', tile: any(), type: any() }, { t: 'open', tile: any(), floor: any(), license: R() < 0.5 }, { t: 'land', tile: any() }, { t: 'sellStock', sector: any(), n: any() }, { t: 'buyStock', sector: any(), n: any() }, { t: 'career', career: any() }, { t: 'answer', yes: true }, { t: 'audit', call: true }, { t: 'tax', halve: true }, { t: 'bid', amount: any() }, { t: 'hardCash' }]);
  if (v.phase === 'tax') return { t: 'tax', halve: R() < 0.5 };
  if (v.phase === 'audit') return { t: 'audit', call: R() < 0.15 };
  if (v.phase === 'turn' && v.offer) return { t: 'answer', yes: R() < 0.7 };
  if (v.phase === 'bid' && v.ask.stage !== 'realtor') return { t: 'bid', amount: R() < 0.3 ? 0 : Math.min(v.me.cash, v.ask.floor + 1 + Math.floor(R() * 4)) };
  if (v.phase === 'hard') {
    const o = v.ask.options, c = [];
    if (o.cash) c.push({ t: 'hardCash' });
    if (o.biz.length) { const b = pick(o.biz); c.push({ t: 'hardClose', tile: b.tile, floor: b.floor }); }
    if (o.floors.length) { const b = pick(o.floors); c.push({ t: 'hardSell', tile: b.tile, floor: b.floor }); }
    if (c.length) return pick(c);
  }
  if (v.phase === 'turn' && R() < 0.35) {
    const to = pick(v.names.map((_, i) => i).filter((i) => i !== me));
    if (R() < 0.12) return { t: 'offer', kind: 'career', to, price: Math.floor(R() * 5) };
    const fl = v.tiles.flatMap((t) => t.floors.length ? t.floors.map((f, h) => ({ tile: t.id, floor: h, own: f.owner })) : t.owner != null ? [{ tile: t.id, floor: null, own: t.owner }] : []);
    if (fl.length) { const x = pick(fl); return { t: 'offer', kind: x.own === me ? 'sell' : 'buy', to: x.own === me ? to : x.own, tile: x.tile, floor: x.floor, price: 1 + Math.floor(R() * 9) }; }
  }
  if (v.phase === 'turn' && R() < 0.12) { const sec = pick(v.sectors); if (v.me.shares[sec]) return { t: 'sellStock', sector: sec, n: 1 + Math.floor(R() * v.me.shares[sec]) }; }
  return botMove(v, R() < 0.5 ? 'easy' : 'normal');
}

test('every price and payment matches a second calculation', () => {
  const seen = {}, moves = {};
  let refused = 0;
  for (const n of [3, 4, 5, 6]) for (let g = 0; g < 60; g++) {
    let s = createGame(Array.from({ length: n }, (_, i) => 'P' + i), g * 977 + n), steps = 0, bad = 0;
    helped.clear();
    while (s.phase !== 'over' && steps++ < 6000) {
      const w = waiting(s), p = w[Math.floor(Math.random() * w.length)];
      if (Math.random() < 0.05) { const who = (p + 1 + Math.floor(Math.random() * (n - 1))) % n; s = act(s, p, { t: 'refuse', who, on: Math.random() < 0.5 }); }
      const v = view(s, p), a = bad > 8 ? botMove(v) : randomMove(v), before = JSON.stringify(s);
      let r;
      try { r = act(s, p, a); } catch (e) {
        if (!(e instanceof RuleError)) throw e;
        assert.equal(JSON.stringify(s), before, 'a refused move changed the game');
        refused++; bad++; continue;
      }
      bad = 0;
      assert.equal(JSON.stringify(s), before, 'a move changed the old state');
      check(r);
      // The price shown on the phone is the price paid.
      const shown = a.t === 'build' ? v.bills?.build[a.tile][a.type] : a.t === 'land' ? v.bills?.land[a.tile] : a.t === 'buyStock' ? v.bills?.stock.find((k) => k.sector === a.sector)[a.n === 1 ? 'one' : 'two'] : a.t === 'open' ? v.bills?.open.find((o) => o.tile === a.tile && o.floor === a.floor)[a.license ? 'licensed' : 'plain'] : null;
      if (shown && s.phase === 'turn' && r.phase === 'turn' && r.turn === s.turn && r.round === s.round) {
        const bonus = a.t === 'build' && s.tiles[a.tile].floors.length === 2 && s.career[p] === 4 ? (n >= 5 ? 3 : 5) : 0;
        assert.equal(s.cash[p] - r.cash[p] + bonus, shown.cost, 'the phone showed the wrong price');
      }
      const k = compare(s, p, a, r); seen[k] = (seen[k] || 0) + 1; moves[a.t] = (moves[a.t] || 0) + 1;
      if (s.phase === 'tax' && a.halve) helped.add(p);
      if (r.phase !== 'tax') helped.clear();
      // Net worth, counted by hand.
      for (let i = 0; i < n; i++) {
        let x = r.cash[i]; for (const sec of r.sectors) x += r.shares[i][sec] * value(r, sec);
        for (const t of r.tiles) { if (t.owner === i) x += t.floors.length ? 4 : 2; t.floors.forEach((f, h) => { if (f.owner === i) x += h + 1; if (f.biz && f.biz.owner === i) x += 2; }); }
        assert.equal(view(r, i).me.worth.total, x, 'net worth');
      }
      // Shares are never created or lost, except 2 for each business opened.
      const all = (z) => z.supply.reduce((q, y) => q + y, 0) + z.shares.flat().reduce((q, y) => q + y, 0);
      assert.equal(all(r) - all(s), a.t === 'open' ? 2 : 0, 'share count');
      s = r;
    }
    assert.equal(s.phase, 'over', 'a game got stuck');
  }
  console.log('compared', JSON.stringify(seen), 'moves', JSON.stringify(moves), 'refused', refused);
});
