// Computer players. They only see what a person in their seat would see (the result of view()).
import { CONFIG as C } from '../config.js';

const SIZE = C.sizes;
const rand = (a, b) => a + Math.random() * (b - a);
const noise = (sd) => sd * (Math.random() + Math.random() + Math.random() - 1.5) * 1.6;

export function roundsLeft(v) {
  let top = v.me.worth.total;
  for (let p = 0; p < v.n; p++) {
    if (p === v.me.p) continue;
    let w = 14;
    for (const t of v.tiles) {
      if (t.owner === p) w += t.floors.length ? 4 : 2;
      t.floors.forEach((f, h) => { if (f.owner === p) w += C.floor[h].bank / 2; if (f.biz?.owner === p) w += 2; });
    }
    top = Math.max(top, w + v.lastPay[p] * 2);
  }
  const pace = 8 + 2.2 * v.round;
  return Math.max(1.2, Math.min((v.goal - top) / pace, v.maxRounds - v.round + 0.5));
}

const booms = (v, sec) => v.market.filter((c) => c.k === 'boom' && c.sector === sec).length;

function floorValue(v, t, h, type, L) {
  const full = t.floors.length === C.floorsPerBuilding;
  const missing = C.floorsPerBuilding - Math.max(t.floors.length, h + 1);
  const chance = full ? 1 : [0.95, 0.82, 0.64, 0.46][Math.min(3, missing)];
  const wait = full ? 0 : missing * 0.6;
  let inc = [2, 1.7, 2.4, 1.5][type];
  if (full && type && t.floors[h]?.biz) inc = [2, 2, 3, 2][type];
  const boom = 0.06 * L * (type === 3 ? 5 : 1);
  let val = C.floor[h].bank / 2 + chance * (inc * Math.max(0, L - wait - (type && !full ? 1 : 0)) + boom) - 0.12 * L;
  if (h === 0) val += 4 + chance;
  return val;
}

function turnMove(v, sd) {
  const me = v.me, L = roundsLeft(v), out = [];
  const taxSoon = v.market[0].k === 'tax' ? 1 : v.market[1].k === 'tax' ? 0.5 : 0;
  const keep = Math.min(taxSoon * v.lastPay[me.p] / 2, me.cash * 0.6);
  const budget = me.cash - keep;
  const lots = v.tiles.filter((t) => t.owner == null).length;

  v.tiles.forEach((t) => {
    const h = t.floors.length;
    const mineHere = v.tiles.filter((x) => x.sector === t.sector && x.owner === me.p).length;
    const landBonus = (mineHere === 1 ? 3 : 0) + (t.size === 3 ? 1 : 0);
    v.bills.build[t.id].forEach((b, type) => {
      if (b.why || b.cost > budget) return;
      let val = floorValue(v, t, h, type, L) + (h === 0 ? landBonus : 0);
      if (h === 3) val += me.shares[t.sector] * 2 + 0.6 * L * t.floors.filter((f) => f.owner === me.p).length;
      if (type === 3) val += (booms(v, t.sector) && h === 3 ? 4 : 0) - 1.5;
      if (v.career[me.p] === 4 && h === 2) val += C.players[v.n].entrepreneurBonus;
      out.push({ score: val - b.cost, a: { t: 'build', tile: t.id, type, end: Math.random() < 0.5 } });
    });
    const lb = v.bills.land[t.id];
    if (!lb.why && lb.cost <= budget) out.push({ score: 2 + landBonus - lb.cost + (lots < 6 ? 1.5 : 0), a: { t: 'land', tile: t.id } });
  });
  for (const o of v.bills.open) {
    const t = v.tiles[o.tile], f = t.floors[o.floor];
    const inc = f.type === 1 ? C.income.businessInShops : C.income.business;
    const lic = !o.licensed.why && o.licensed.cost <= budget && L > o.licensed.cost - o.plain.cost + 0.5;
    const b = lic ? o.licensed : o.plain;
    if (b.why || b.cost > budget) continue;
    out.push({ score: 2 + inc * L * 0.95 - 0.15 * L - (lic ? 0 : L) + booms(v, t.sector) - b.cost, a: { t: 'open', tile: o.tile, floor: o.floor, license: lic } });
  }
  for (const k of v.bills.stock) {
    const u = v.values[k.sector], done = v.tiles.filter((t) => t.sector === k.sector && t.floors.length === 4).length;
    const possible = v.tiles.filter((t) => t.sector === k.sector && t.floors.length >= 1 && t.floors.length < 4).length;
    const grow = Math.min(3 - done, possible * Math.min(1, L * 0.22)) * 2;
    [[1, k.one], [2, k.two]].forEach(([n, b]) => {
      if (b.why || b.cost > budget) return;
      out.push({ score: n * (u + grow * 0.7 + L / 2 + booms(v, k.sector) * u / 2 + 0.03 * L * u) - b.cost, a: { t: 'buyStock', sector: k.sector, n } });
    });
    if (me.cash < 4 && me.shares[k.sector] >= 2 && L > 3) out.push({ score: 1 - (u - k.sell) * 1.2, a: { t: 'sellStock', sector: k.sector, n: 1 } });
  }
  if (!out.length) return { t: 'end' };
  let best = null, top = -Infinity;
  for (const o of out) { const x = o.score + noise(sd); if (x > top) { top = x; best = o; } }
  if (best.score < -2.5) return { t: 'end' };
  return best.a;
}

function dealMove(v, eager) {
  const me = v.me, L = roundsLeft(v), realtor = v.career[me.p] === 3;
  if (v.deals >= C.maxDeals || v.offersLeft < 1 || v.round < 2 || Math.random() > (realtor ? 0.6 : 0.16) * eager) return null;
  const pick = (a) => a[Math.floor(Math.random() * a.length)];
  const all = v.tiles.flatMap((t) => t.floors.map((f, h) => ({ t, f, h }))).filter((o) => !v.sold.includes(o.t.id + ':' + o.h));
  const mine = all.filter((o) => o.f.owner === me.p), others = all.filter((o) => o.f.owner !== me.p);
  if (mine.length && Math.random() < 0.5) {
    const { t, f, h } = pick(mine);
    const buyers = v.names.map((_, i) => i).filter((i) => i !== me.p && v.pieces[i][f.type] > 0);
    if (!buyers.length) return null;
    const own = floorValue(v, t, h, f.type, L) - (v.pieces[me.p].reduce((a, b) => a + b, 0) < 2 ? 3 : 0);
    const price = Math.max(C.floor[h].bank / 2, Math.ceil(own * rand(1.05, 1.35)));
    return { t: 'offer', kind: 'sell', to: pick(buyers), tile: t.id, floor: h, price };
  }
  if (others.length) {
    const { t, f, h } = pick(others);
    if (!v.pieces[me.p][f.type]) return null;
    const val = floorValue(v, t, h, f.type, L) + (h === 0 && v.tiles.some((x) => x.sector === t.sector && x.owner === me.p) ? 4 : 0);
    const price = Math.floor(val * rand(0.7, 0.95));
    if (price < C.floor[h].bank / 2 || price + 3 > me.cash) return null;
    return { t: 'offer', kind: 'buy', to: f.owner, tile: t.id, floor: h, price };
  }
  return null;
}

function answerOffer(v) {
  const o = v.offer, me = v.me, L = roundsLeft(v);
  if (o.kind === 'career') return { t: 'answer', yes: o.price >= 6 && Math.random() < 0.6 };
  if (o.floor == null) return { t: 'answer', yes: o.kind === 'sell' ? me.cash > o.price + 8 && o.price <= C.land[v.tiles[o.tile].size] : o.price >= C.land[v.tiles[o.tile].size] + 2 };
  const t = v.tiles[o.tile], f = t.floors[o.floor];
  const val = floorValue(v, t, o.floor, f.type, L) * rand(0.9, 1.1);
  if (o.kind === 'sell') return { t: 'answer', yes: me.cash >= o.price + (o.fee || 0) && val + (o.floor === 0 ? 2 : 0) > o.price + (o.fee || 0) };
  const pieceHelp = v.pieces[me.p].reduce((a, b) => a + b, 0) < 2 ? 3 : 0;
  return { t: 'answer', yes: o.price + pieceHelp > val + (o.floor === 0 ? 2 : 0) };
}

// Returns the next action for the player whose view this is, or null if nothing is needed.
export function botMove(v, level = 'normal') {
  const me = v.me, p = me.p, sd = level === 'easy' ? 6 : 1.8;
  if (!v.waiting.includes(p)) return null;
  const L = roundsLeft(v);
  switch (v.phase) {
    case 'place': return { t: 'place', cells: v.placements[Math.floor(Math.random() * v.placements.length)] };
    case 'turn':
      if (v.offer) return answerOffer(v);
      return dealMove(v, v.actions > 0 ? 1 : 0.7) || (v.actions > 0 ? turnMove(v, sd) : { t: 'end' });
    case 'tax': return { t: 'tax', halve: true };
    case 'audit': return { t: 'audit', call: me.worth.total >= v.goal };
    case 'hard': {
      const o = v.ask.options, c = [];
      if (o.cash) c.push([C.hardTimesCash, { t: 'hardCash' }]);
      if (o.shares) {
        const list = v.sectors.flatMap((s) => Array(me.shares[s]).fill(s)).sort((a, b) => v.values[a] - v.values[b]).slice(0, 2);
        c.push([v.values[list[0]] + v.values[list[1]] + L, { t: 'hardShares', sectors: list }]);
      }
      for (const b of o.biz) c.push([2 + 3 * L, { t: 'hardClose', tile: b.tile, floor: b.floor }]);
      for (const f of o.floors) { const t = v.tiles[f.tile]; c.push([floorValue(v, t, f.floor, t.floors[f.floor].type, L) - f.price, { t: 'hardSell', tile: f.tile, floor: f.floor }]); }
      c.sort((a, b) => a[0] - b[0]);
      return c[0][1];
    }
    case 'hardOffer': {
      const t = v.tiles[v.ask.tile], h = v.ask.floor;
      return { t: 'answer', yes: floorValue(v, t, h, t.floors[h].type, L) > C.floor[h].bank / 2 };
    }
    case 'debt': {
      const c = v.tiles.flatMap((t) => t.floors.map((f, h) => ({ t, f, h }))).filter((o) => o.f.owner === p)
        .map((o) => [floorValue(v, o.t, o.h, o.f.type, L) - C.floor[o.h].bank / 2, o]).sort((a, b) => a[0] - b[0]);
      return { t: 'debtSell', tile: c[0][1].t.id, floor: c[0][1].h };
    }
    case 'bid': {
      const t = v.tiles[v.ask.tile], h = v.ask.floor, half = C.floor[h].bank / 2;
      const val = floorValue(v, t, h, t.floors[h].type, L);
      if (v.ask.stage === 'realtor') return { t: 'answer', yes: val > half };
      const bid = Math.min(me.cash, Math.floor(val * rand(0.55, 0.85)));
      return { t: 'bid', amount: bid >= half ? bid : 0 };
    }
    default: return null;
  }
}
