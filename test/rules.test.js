import test from 'node:test';
import assert from 'node:assert/strict';
import { createGame, act, view, waiting, worthParts, incomeParts, shareValue, sectorAt, placements } from '../src/rules.js';
import { playGame } from './simulate.js';

const NAMES = ['Ann', 'Bo', 'Cy', 'Di', 'Ed', 'Flo'];
// Careers by number: 0 Contractor, 1 Banker, 2 Finance, 3 Realtor, 4 Entrepreneur, 5 City Planner
function game(careers = [0, 1, 2, 3, 4, 5], cash = 100) {
  let s = createGame(NAMES.slice(0, careers.length), 7, careers);
  while (s.phase === 'place') s = act(s, s.cur, { t: 'place', cells: placements(s)[0] });
  s.cash = s.cash.map(() => cash);
  return s;
}
const turnOf = (s, p) => { s.cur = p; s.turn = (p - s.first + s.n) % s.n; s.actions = 2; s.deals = 0; s.offers = 0; s.offer = null; return s; };
const floor = (type, owner, tile, biz = null) => ({ type, owner, cells: tile.cells.slice(0, type > 1 ? 3 : 2), biz, marked: false });
function fill(s, id, owners, types = [0, 0, 0, 0]) {
  const t = s.tiles[id]; t.owner = owners[0];
  t.floors = owners.map((o, i) => { s.pieces[o][types[i]]--; return floor(types[i], o, t); });
  return t;
}
const tile = (s, size, sec) => s.tiles.find((t) => t.size === size && (sec == null || t.sector === sec) && t.owner == null).id;
const no = (f, re) => assert.throws(f, (e) => e.constructor.name === 'RuleError' && (!re || re.test(e.message)));
function endRound(s, card) { // finish the last turn of the round with a chosen Market card
  s.market = [card, { k: 'slump', sector: 0 }];
  s.turn = s.n - 1; s.cur = (s.first + s.turn) % s.n;
  return act(s, s.cur, { t: 'end' });
}

test('sectors: 16 squares downtown, 12 in each corner', () => {
  const c = [0, 0, 0, 0, 0];
  for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) c[sectorAt(x, y)]++;
  assert.deepEqual(c, [16, 12, 12, 12, 12]);
});
test('setup matches the player count', () => {
  for (const [n, tiles, goal] of [[3, 9, 150], [4, 12, 175], [5, 15, 200], [6, 15, 200]]) {
    const s = game([0, 1, 2, 3, 4, 5].slice(0, n)); assert.equal(s.tiles.length, tiles); assert.equal(s.goal, goal);
  }
});

test('building: own career, someone else\'s, refused, and unused', () => {
  let s = turnOf(game(), 0); const id = tile(s, 2);
  let a = act(s, 0, { t: 'build', tile: id, type: 0 });
  assert.equal(a.cash[0], 100 - 4 - 1);
  s = turnOf(game(), 1); fill(s, id, [1]);
  a = act(s, 1, { t: 'build', tile: id, type: 0 }); // floor 2 costs 3, Contractor keeps 1
  assert.equal(a.cash[1], 97); assert.equal(a.cash[0], 101);
  a = act(act(s, 0, { t: 'refuse', who: 1, on: true }), 1, { t: 'build', tile: id, type: 0 });
  assert.equal(a.cash[1], 96); assert.equal(a.cash[0], 100);
  s = turnOf(game([1, 2, 3]), 0); const j = tile(s, 2); fill(s, j, [0]);
  a = act(s, 0, { t: 'build', tile: j, type: 0 });
  assert.equal(a.cash[0], 97);
});
test('Realtor gets cheap land, and a commission in smaller games', () => {
  let s = turnOf(game(), 3); assert.equal(act(s, 3, { t: 'land', tile: tile(s, 3) }).cash[3], 97);
  s = turnOf(game([0, 3, 2]), 0); const a = act(s, 0, { t: 'land', tile: tile(s, 2) });
  assert.equal(a.cash[0], 96); assert.equal(a.cash[1], 102);
});
test('floors must fit, and buildings stop at 4', () => {
  const s = turnOf(game(), 0), two = tile(s, 2), three = tile(s, 3);
  no(() => act(s, 0, { t: 'build', tile: two, type: 2 }), /fit/);
  let a = act(s, 0, { t: 'build', tile: three, type: 0 });
  no(() => act(a, 0, { t: 'build', tile: three, type: 3 }), /fit/);
  fill(s, two, [0, 0, 0, 0]); no(() => act(s, 0, { t: 'build', tile: two, type: 1 }), /finished/);
});
test('building on another player\'s building costs 2 more, and tolls stack', () => {
  const s = turnOf(game(), 0), ids = s.tiles.filter((t) => t.sector === 1 && t.size === 2).map((t) => t.id);
  fill(s, ids[0], [1]);
  let a = act(s, 0, { t: 'build', tile: ids[0], type: 0 });
  assert.equal(a.cash[0], 100 - 2 - 2); assert.equal(a.cash[1], 102);
  fill(s, ids[1], [1]);
  a = act(s, 0, { t: 'build', tile: ids[0], type: 0 });
  assert.equal(a.cash[0], 100 - 2 - 2 - 2); assert.equal(a.cash[1], 104);
});
test('someone else cannot build floor 1 on your lot', () => {
  const s = turnOf(game(), 0), id = tile(s, 2); s.tiles[id].owner = 1;
  no(() => act(s, 0, { t: 'build', tile: id, type: 0 }), /owns this lot/);
});
test('Entrepreneur bonus on the 3rd floor', () => {
  const s = turnOf(game(), 4), id = tile(s, 2); fill(s, id, [4, 4]);
  assert.equal(act(s, 4, { t: 'build', tile: id, type: 0 }).cash[4], 100 - 5 + 3);
});

test('businesses: where they can open, licenses and new shares', () => {
  const s = turnOf(game(), 0), id = tile(s, 2, 1); fill(s, id, [1, 1, 1, 0], [1, 0, 1, 1]);
  const open = (floor, license = true) => act(s, 0, { t: 'open', tile: id, floor, license });
  no(() => open(1), /Apartments/); no(() => open(3), /own floor/);
  const a = open(0);
  assert.equal(a.cash[0], 100 - 6 - 3); assert.equal(a.cash[4], 102); assert.equal(a.cash[5], 103);
  assert.equal(a.supply[1], s.supply[1] + 2);
  no(() => act(a, 0, { t: 'open', tile: id, floor: 0 }), /taken/);
  s.tiles[id].floors.pop(); no(() => open(0), /not finished/);
});
test('stock: value, broker fee and selling', () => {
  const s = turnOf(game(), 0), id = tile(s, 2, 1);
  assert.equal(shareValue(s, 1), 2); fill(s, id, [1, 1, 1, 1]); assert.equal(shareValue(s, 1), 4);
  const a = act(s, 0, { t: 'buyStock', sector: 1, n: 2 });
  assert.equal(a.cash[0], 100 - 8 - 1); assert.equal(a.cash[2], 101);
  assert.equal(act(a, 0, { t: 'sellStock', sector: 1, n: 2 }).cash[0], 91 + 4);
  const f = turnOf(structuredClone(s), 2); f.shares[2][1] = 1;
  assert.equal(act(f, 2, { t: 'sellStock', sector: 1, n: 1 }).cash[2], 104);
  s.supply[1] = 1; no(() => act(s, 0, { t: 'buyStock', sector: 1, n: 2 }), /Only 1/);
});

test('income: finished buildings, minimum, slump and interest', () => {
  const s = game(), id = tile(s, 3, 1);
  assert.equal(incomeParts(s, 0).total, 3);
  fill(s, id, [0, 0, 0, 0], [3, 2, 1, 0]);
  s.tiles[id].floors.slice(0, 3).forEach((f) => { f.biz = { owner: 2, licensed: true }; });
  s.shares[0][1] = 3;
  assert.equal(incomeParts(s, 0).total, 2 + 3 + 2 + 2 + 1);
  assert.equal(incomeParts(s, 2).total, 3 + 3 + 4);
  s.slump = 1; assert.equal(incomeParts(s, 2).total, 3); assert.equal(incomeParts(s, 0).total, 10);
  s.tiles[id].floors.pop(); assert.equal(incomeParts(s, 0).total, 3);
  s.cash[1] = 17; assert.equal(incomeParts(s, 1).interest, 3); s.cash[1] = 90; assert.equal(incomeParts(s, 1).interest, 5);
});
test('no going below zero', () => { const s = turnOf(game(undefined, 3), 0); no(() => act(s, 0, { t: 'land', tile: tile(s, 2) }), /need \$1K more/); });

test('deals: price floor, pieces, fee, building ownership and once a round', () => {
  const s = turnOf(game(), 0), id = tile(s, 2, 1); fill(s, id, [0, 0], [1, 1]);
  const offer = (o) => act(s, 0, { t: 'offer', kind: 'sell', to: 1, tile: id, floor: 0, price: 6, ...o });
  no(() => offer({ floor: 1, price: 1 }), /at least \$2K/);
  let a = act(offer({}), 1, { t: 'answer', yes: true });
  assert.equal(a.cash[0], 106); assert.equal(a.cash[1], 100 - 6 - 2); assert.equal(a.cash[3], 102);
  assert.equal(a.tiles[id].owner, 1); assert.equal(a.pieces[0][1], 2); assert.equal(a.pieces[1][1], 2); assert.equal(a.actions, 1);
  no(() => act(turnOf(a, 1), 1, { t: 'offer', kind: 'sell', to: 0, tile: id, floor: 0, price: 6 }), /already sold/);
  a = act(offer({}), 1, { t: 'answer', yes: false }); assert.equal(a.actions, 2);
  s.pieces[1][1] = 0; no(() => offer({}), /no Shops/);
});
test('Realtor deals are free, at most 2 a turn', () => {
  let s = turnOf(game(), 3); const id = tile(s, 2, 1); fill(s, id, [3, 3, 3], [0, 0, 0]);
  for (let f = 0; f < 2; f++) s = act(act(s, 3, { t: 'offer', kind: 'sell', to: 0, tile: id, floor: f, price: 5 }), 0, { t: 'answer', yes: true });
  assert.equal(s.actions, 2); assert.equal(s.cash[0], 90);
  no(() => act(s, 3, { t: 'offer', kind: 'sell', to: 0, tile: id, floor: 2, price: 5 }), /deals for this turn/);
});
test('changing careers', () => {
  let s = turnOf(game([0, 1, 2]), 0);
  assert.equal(act(s, 0, { t: 'career', career: 4 }).career[0], 4);
  no(() => act(s, 0, { t: 'career', career: 1 }), /already has/);
  s = act(act(s, 0, { t: 'offer', kind: 'career', to: 1, price: 3 }), 1, { t: 'answer', yes: true });
  assert.deepEqual(s.career, [1, 0, 2]); assert.equal(s.cash[0], 92); assert.equal(s.cash[1], 103);
});

test('Boom', () => {
  const s = game(), id = tile(s, 3, 1); s.round = 1; fill(s, id, [0, 0, 0, 0], [3, 0, 0, 0]);
  s.tiles[id].floors[0].biz = { owner: 2, licensed: true }; s.shares[4][1] = 2;
  const a = endRound(s, { k: 'boom', sector: 1 });
  assert.equal(a.cash[0] - (a.cur === 0 ? a.lastPay[0] : 0), 108);
  assert.equal(a.cash[4] - (a.cur === 4 ? a.lastPay[4] : 0), 104);
});
test('license check', () => {
  const s = game(), id = tile(s, 2, 1); fill(s, id, [1, 1, 1, 1], [1, 1, 1, 0]);
  s.tiles[id].floors[0].biz = { owner: 0, licensed: false };
  const a = endRound(s, { k: 'slump', sector: 3 });
  assert.equal(a.cash[0] - (a.cur === 0 ? a.lastPay[0] : 0), 99);
});
test('Tax Day: half of the paycheck, Banker help and the Banker\'s own discount', () => {
  const s = game(); s.lastPay = [21, 21, 2, 0, 0, 0];
  let a = endRound(s, { k: 'tax' });
  assert.deepEqual(waiting(a), [0]);
  const help = act(a, 0, { t: 'tax', halve: true }), full = act(a, 0, { t: 'tax', halve: false });
  const net = (x, p) => x.cash[p] - (x.cur === p ? x.lastPay[p] : 0);
  assert.equal(net(help, 0), 100 - 5 - 2); assert.equal(net(help, 1), 100 - 5 + 2); assert.equal(net(help, 2), 99); assert.equal(net(full, 0), 90);
});
test('Tax you cannot pay: Realtor first, then bids, and no one goes below zero', () => {
  const s = game(undefined, 20); const id = tile(s, 2, 1); fill(s, id, [0, 0]);
  s.lastPay = [40, 0, 0, 0, 0, 0]; s.cash[0] = 1;
  let a = endRound(s, { k: 'tax' });
  assert.equal(a.phase, 'debt');
  a = act(a, 0, { t: 'debtSell', tile: id, floor: 1 });
  assert.deepEqual(waiting(a), [3]);
  a = act(a, 3, { t: 'answer', yes: false });
  assert.equal(a.phase, 'bid');
  for (const p of waiting(a)) a = act(a, p, { t: 'bid', amount: p === 2 ? 7 : p === 1 ? 4 : 0 });
  assert.equal(a.tiles[id].floors[1].owner, 2); assert.equal(a.cash[2], 13);
  assert.equal(a.phase, 'debt'); // still owes, sells the last floor to the richest player
  a = act(act(a, 0, { t: 'debtSell', tile: id, floor: 0 }), 3, { t: 'answer', yes: false });
  while (a.phase === 'bid') a = act(a, waiting(a)[0], { t: 'bid', amount: 0 });
  assert.notEqual(a.tiles[id].owner, 0);
  assert.ok(a.cash.every((c) => c >= 0));
});
test('a bill with no floors to sell: land, then shares, then forgiven', () => {
  const s = game(undefined, 20); const id = tile(s, 2, 1); s.tiles[id].owner = 0; s.shares[0][1] = 2; s.lastPay = [40, 0, 0, 0, 0, 0]; s.cash[0] = 1;
  const a = endRound(s, { k: 'tax' }), supply = s.supply[1];
  assert.equal(a.cash[0] - (a.cur === 0 ? a.lastPay[0] : 0), 0);
  assert.equal(a.tiles[id].owner, null); assert.equal(a.shares[0][1], 0); assert.equal(a.supply[1], supply + 2);
  s.cash[0] = 17; const b = act(endRound(s, { k: 'tax' }), 0, { t: 'tax', halve: false }); // land covers 2 of the last 3, then one share pays 1
  assert.equal(b.cash[0] - (b.cur === 0 ? b.lastPay[0] : 0), 0); assert.equal(b.shares[0][1], 1);
});
test('Hard Times: every choice', () => {
  const s = game(); const id = tile(s, 2, 1); fill(s, id, [1, 1, 1, 0], [1, 1, 1, 0]);
  s.tiles[id].floors[0].biz = { owner: 0, licensed: true }; s.shares[0][1] = 2; s.lastPay = [9, 5, 1, 1, 1, 1];
  const a = endRound(s, { k: 'hard' });
  assert.deepEqual(waiting(a), [0]);
  const net = (x, p) => x.cash[p] - (x.cur === p ? x.lastPay[p] : 0);
  assert.equal(net(act(a, 0, { t: 'hardCash' }), 0), 92);
  assert.equal(act(a, 0, { t: 'hardShares', sectors: [1, 1] }).shares[0][1], 0);
  assert.equal(act(a, 0, { t: 'hardClose', tile: id, floor: 0 }).tiles[id].floors[0].biz, null);
  let b = act(a, 0, { t: 'hardSell', tile: id, floor: 3 });
  assert.deepEqual(waiting(b), [3]); b = act(b, 3, { t: 'answer', yes: true });
  assert.equal(b.tiles[id].floors[3].owner, 3); assert.equal(net(b, 0), 104);
});

test('audit: wrong call, right call, and someone richer wins', () => {
  const s = game(undefined, 50); s.round = 6; s.cash = [210, 50, 250, 50, 50, 50];
  let a = endRound(s, { k: 'slump', sector: 1 });
  assert.equal(a.phase, 'audit');
  for (const p of waiting(a)) a = act(a, p, { t: 'audit', call: p === 0 });
  assert.equal(a.phase, 'over'); assert.equal(a.over.caller, 0); assert.equal(a.over.winner, 2);
  s.cash = [50, 50, 50, 50, 50, 50];
  a = endRound(s, { k: 'slump', sector: 1 });
  for (const p of waiting(a)) a = act(a, p, { t: 'audit', call: p === 0 });
  assert.equal(a.round, 7); assert.equal(a.cash[0] - (a.cur === 0 ? a.lastPay[0] : 0), 45);
});
test('the game ends after round 15', () => {
  const s = game(); s.round = 15; let a = endRound(s, { k: 'slump', sector: 1 });
  for (const p of waiting(a)) a = act(a, p, { t: 'audit', call: false });
  assert.equal(a.phase, 'over'); assert.equal(a.over.caller, null);
});
test('net worth adds up', () => {
  const s = game(); const id = tile(s, 2, 1); fill(s, id, [0, 0, 0, 0], [1, 0, 0, 0]); s.tiles[id].floors[0].biz = { owner: 2, licensed: true }; s.shares[0][1] = 3;
  assert.deepEqual(worthParts(s, 0), { cash: 100, shares: 12, floors: 10, businesses: 0, land: 2, buildings: 2, total: 126 });
  assert.equal(worthParts(s, 2).businesses, 2);
});

test('hidden information stays hidden', () => {
  const s = game(); s.cash = [71, 72, 73, 74, 75, 76].map((c) => c * 1000 + 1); s.shares[1][1] = 987654;
  const board = JSON.stringify(view(s, null)), mine = JSON.stringify(view(s, 0));
  for (const p of [0, 1, 2, 3, 4, 5]) assert.ok(!board.includes(String(s.cash[p])), 'the board leaks cash');
  for (const p of [1, 2, 3, 4, 5]) assert.ok(!mine.includes(String(s.cash[p])), 'a phone leaks cash');
  assert.ok(!board.includes('987654') && !mine.includes('987654'));
  assert.ok(!('deck' in view(s, 0)));
  const o = act(turnOf(fillOffer(s), 0), 0, { t: 'offer', kind: 'sell', to: 1, tile: fillOffer.id, floor: 0, price: 41 });
  assert.equal(view(o, 1).offer.price, 41); assert.equal(view(o, 2).offer.price, undefined); assert.equal(view(o, null).offer.price, undefined);
});
function fillOffer(s) { const x = structuredClone(s); fillOffer.id = tile(x, 2, 1); fill(x, fillOffer.id, [0]); return x; }

test('odd requests are refused, not crashes', () => {
  const s = turnOf(game(), 0);
  for (const a of [null, {}, { t: 'build' }, { t: 'build', tile: 99, type: 0 }, { t: 'build', tile: 0, type: 1.5 }, { t: 'land', tile: 'x' }, { t: 'open', tile: 0, floor: 9 }, { t: 'buyStock', sector: 0, n: -2 }, { t: 'sellStock', sector: 0, n: 0.5 }, { t: 'offer', kind: 'sell', to: 0 }, { t: 'offer', kind: 'career', to: 1, price: -5 }, { t: '__proto__' }]) no(() => act(s, 0, a));
  no(() => act(s, 1, { t: 'end' }), /Not your turn/);
});

test('200 full computer games at each player count, checked after every move', () => {
  for (const n of [3, 4, 5, 6]) for (let g = 0; g < 200; g++) playGame(n, g * 31 + n, g % 4 ? 'normal' : 'easy');
});
