// Skyline rules. No network or screen code in here.
import { CONFIG as C, SECTORS, TYPES, CAREERS } from '../config.js';

export class RuleError extends Error {}
const fail = (m) => { throw new RuleError(m); };
const need = (ok, m) => { if (!ok) fail(m); };
const isInt = Number.isInteger;

// ---------- board ----------
export function sectorAt(x, y) {
  if (x >= 2 && x < 6 && y >= 2 && y < 6) return 0;
  return 1 + (x >= 4 ? 1 : 0) + (y >= 4 ? 2 : 0);
}
const START_TILES = [
  [[2, 2], [3, 2]], [[4, 5], [5, 5]],
  [[3, 0], [3, 1]], [[0, 3], [1, 3]],
  [[4, 0], [4, 1]], [[6, 3], [7, 3]],
  [[0, 4], [1, 4]], [[3, 6], [3, 7]],
  [[6, 4], [7, 4]], [[4, 6], [4, 7]],
];
const key = (c) => c[0] + ',' + c[1];

// ---------- random numbers (seeded, stored in the state) ----------
function rnd(s) {
  s.rng = (s.rng + 0x6d2b79f5) | 0;
  let t = s.rng;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
function shuffle(s, a) {
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rnd(s) * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}

// ---------- setup ----------
export function createGame(names, seed = 1, careers = null) {
  const n = names.length;
  need(C.players[n], 'Skyline needs 3 to 6 players.');
  const setup = C.players[n];
  const s = {
    n, names: [...names], rng: seed | 0, round: 1, first: 0, turn: 0, cur: 0, actions: 0, deals: 0, offers: 0,
    phase: 'place', goal: setup.goal, sectors: setup.sectors,
    cash: Array(n).fill(C.startCash), lastPay: Array(n).fill(0),
    shares: names.map(() => SECTORS.map(() => 0)),
    pieces: names.map(() => [...C.pieces]),
    refuse: names.map(() => Array(n).fill(false)),
    supply: SECTORS.map((_, i) => (setup.sectors.includes(i) ? setup.shares : 0)),
    tiles: [], sold: [], slump: null, deck: [], discard: [], market: [],
    offer: null, ask: null, queue: [], log: [], history: [], over: null, seq: 0,
  };
  s.career = careers ? [...careers] : shuffle(s, CAREERS.map((_, i) => i)).slice(0, n);
  for (const cells of START_TILES) {
    const sec = sectorAt(...cells[0]);
    if (setup.sectors.includes(sec)) s.tiles.push({ id: s.tiles.length, sector: sec, size: 2, cells, owner: null, floors: [] });
  }
  for (const sec of setup.sectors) {
    for (let i = 0; i < C.deck.boomsPerSector; i++) s.deck.push({ k: 'boom', sector: sec });
    for (let i = 0; i < C.deck.slumpsPerSector; i++) s.deck.push({ k: 'slump', sector: sec });
  }
  for (let i = 0; i < C.deck.taxDays; i++) s.deck.push({ k: 'tax' });
  for (let i = 0; i < C.deck.hardTimes; i++) s.deck.push({ k: 'hard' });
  shuffle(s, s.deck);
  s.market = [s.deck.shift(), s.deck.shift()];
  const planner = s.career.indexOf(5);
  s.first = planner >= 0 ? (planner + 1) % n : Math.floor(rnd(s) * n);
  s.placeOrder = setup.sectors.map((_, i) => (planner >= 0 ? planner : (s.first + i) % n));
  s.cur = s.placeOrder[0];
  note(s, planner >= 0 ? `${s.names[planner]} is the City Planner and is laying out the city.` : 'Players take turns laying out the city.');
  return s;
}

function note(s, text, kind = 'info') {
  s.log.push({ id: ++s.seq, round: s.round, text, kind });
  if (s.log.length > 250) s.log.shift();
}

export function placements(s) {
  const used = new Set(s.tiles.flatMap((t) => t.cells.map(key)));
  const have = new Set(s.tiles.filter((t) => t.size === 3).map((t) => t.sector));
  const out = [];
  for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) for (const [dx, dy] of [[1, 0], [0, 1]]) {
    const cells = [0, 1, 2].map((k) => [x + dx * k, y + dy * k]);
    if (cells.some((c) => c[0] > 7 || c[1] > 7 || used.has(key(c)))) continue;
    const sec = sectorAt(x, y);
    if (!s.sectors.includes(sec) || have.has(sec) || cells.some((c) => sectorAt(...c) !== sec)) continue;
    out.push(cells);
  }
  return out;
}

// ---------- facts ----------
export const finished = (t) => t.floors.length === C.floorsPerBuilding;
export const shareValue = (s, sec) => C.shareBase + C.sharePerBuilding * s.tiles.filter((t) => t.sector === sec && finished(t)).length;
export const halfFloor = (level) => C.floor[level].bank / 2;
export const halfLand = (t) => C.land[t.size] / 2;
export const holder = (s, career) => s.career.indexOf(career);

export function tollOwner(s, sec, p) {
  const count = {};
  for (const t of s.tiles) if (t.sector === sec && t.floors.length) count[t.owner] = (count[t.owner] || 0) + 1;
  for (const o in count) if (count[o] >= C.tollBuildings && +o !== p) return +o;
  return null;
}

export function worthParts(s, p) {
  const w = { cash: s.cash[p], shares: 0, floors: 0, businesses: 0, land: 0, buildings: 0 };
  for (const sec of s.sectors) w.shares += s.shares[p][sec] * shareValue(s, sec);
  for (const t of s.tiles) {
    if (t.owner === p) { w.land += C.worth.land; if (t.floors.length) w.buildings += C.worth.building; }
    t.floors.forEach((f, h) => {
      if (f.owner === p) w.floors += halfFloor(h);
      if (f.biz && f.biz.owner === p) w.businesses += C.worth.business;
    });
  }
  w.total = w.cash + w.shares + w.floors + w.businesses + w.land + w.buildings;
  return w;
}
export const worth = (s, p) => worthParts(s, p).total;

export function incomeParts(s, p) {
  const I = C.income;
  const w = { floors: 0, businesses: 0, shares: 0, topUp: 0, interest: 0 };
  for (const t of s.tiles) {
    if (!finished(t)) continue;
    for (const f of t.floors) {
      if (f.owner === p) {
        if (f.type === 0) w.floors += I.apartments;
        else if (f.biz) w.floors += [0, I.shops, I.offices, I.hotel][f.type];
      }
      if (f.biz && f.biz.owner === p && s.slump !== t.sector) w.businesses += f.type === 1 ? I.businessInShops : I.business;
    }
  }
  w.shares = Math.floor(s.shares[p].reduce((a, b) => a + b, 0) / I.sharesPer1);
  const base = w.floors + w.businesses + w.shares;
  w.topUp = Math.max(0, I.minimum - base);
  if (s.career[p] === 1) w.interest = Math.min(C.interest.max, Math.floor(s.cash[p] / C.interest.per));
  w.total = base + w.topUp + w.interest;
  return w;
}

// ---------- prices ----------
// Returns one line of a bill: what it costs, and how much a career player keeps.
export function priceLine(s, buyer, career, table, label) {
  const j = holder(s, career);
  if (j === buyer) return { label, cost: table.wholesale, note: 'your wholesale price' };
  if (j < 0) return { label, cost: table.career };
  if (s.refuse[j][buyer]) return { label, cost: table.bank, note: `${s.names[j]} won't sell to you` };
  return { label, cost: table.career, to: j, keep: table.career - table.wholesale };
}
const total = (lines) => lines.reduce((a, l) => a + l.cost, 0);

function payBill(s, p, lines) {
  const sum = total(lines);
  need(s.cash[p] >= sum, `You need $${sum - s.cash[p]}K more.`);
  s.cash[p] -= sum;
  for (const l of lines) if (l.to != null) s.cash[l.to] += l.keep;
}

function landLine(s, p, t) {
  const realtor = s.career[p] === 3;
  return { label: `Land, ${t.size} squares`, cost: realtor ? C.landRealtor[t.size] : C.land[t.size] };
}
function tollLine(s, p, t) {
  const o = tollOwner(s, t.sector, p);
  return o == null ? [] : [{ label: `Toll in ${SECTORS[t.sector]}`, cost: C.toll, to: o, keep: C.toll }];
}
function takeLand(s, p, t) {
  t.owner = p;
  const r = holder(s, 3);
  if (r >= 0 && r !== p) s.cash[r] += C.players[s.n].landCommission;
}

export function landBill(s, p, t) {
  if (t.owner != null) return { why: 'Already owned' };
  return bill(s, p, [landLine(s, p, t)]);
}
export function buildBill(s, p, t, type) {
  const h = t.floors.length;
  if (h >= C.floorsPerBuilding) return { why: 'Already finished' };
  if (h === 0 && t.owner != null && t.owner !== p) return { why: `${s.names[t.owner]} owns this lot` };
  const below = h ? C.sizes[t.floors[h - 1].type] : t.size;
  if (C.sizes[type] > below) return { why: 'Too big to fit here' };
  if (!s.pieces[p][type]) return { why: `No ${TYPES[type]} left` };
  const lines = [];
  if (t.owner == null) lines.push(landLine(s, p, t));
  lines.push(priceLine(s, p, 0, C.floor[h], `Floor ${h + 1}`));
  if (h && t.owner !== p) lines.push({ label: `Building on ${s.names[t.owner]}'s building`, cost: C.buildOnOthers, to: t.owner, keep: C.buildOnOthers });
  lines.push(...tollLine(s, p, t));
  return bill(s, p, lines);
}
export function openBill(s, p, t, fi, license) {
  const f = t.floors[fi];
  if (!finished(t)) return { why: 'Building is not finished' };
  if (!f || f.type === 0) return { why: "Apartments can't hold a business" };
  if (f.biz) return { why: 'Already taken' };
  if (f.owner === p) return { why: "You can't open in your own floor" };
  const lines = [priceLine(s, p, 4, C.business, 'Business'), ...tollLine(s, p, t)];
  if (license) lines.push(priceLine(s, p, 5, C.license, 'License'));
  return bill(s, p, lines);
}
export function stockBill(s, p, sec, n) {
  if (!s.sectors.includes(sec)) return { why: 'Closed sector' };
  if (s.supply[sec] < n) return { why: s.supply[sec] ? `Only ${s.supply[sec]} left` : 'None left' };
  return bill(s, p, [{ label: `${n} share${n > 1 ? 's' : ''}`, cost: n * shareValue(s, sec) }, priceLine(s, p, 2, C.brokerFee, 'Broker fee')]);
}
function bill(s, p, lines) {
  const cost = total(lines);
  const r = { cost, lines };
  if (s.cash[p] < cost) r.why = `You need $${cost - s.cash[p]}K more`;
  return r;
}
export const sellShareValue = (s, p, sec) => (s.career[p] === 2 ? 1 : 0.5) * shareValue(s, sec);

export function saleFeeLine(s, buyer, seller) {
  if (s.career[buyer] === 3 || s.career[seller] === 3) return { label: 'Sale fee', cost: 0 };
  return priceLine(s, buyer, 3, C.saleFee, 'Sale fee');
}

// ---------- ownership changes ----------
function moveFloor(s, t, fi, to) {
  const f = t.floors[fi];
  if (!f.marked) s.pieces[f.owner][f.type]++;
  if (s.pieces[to][f.type] > 0) { s.pieces[to][f.type]--; f.marked = false; } else f.marked = true;
  f.owner = to;
  if (fi === 0) t.owner = to;
}
const saleKey = (t, fi) => t.id + ':' + (fi == null ? 'lot' : fi);

// Checks one deal and returns the bill the buyer would pay.
export function dealCheck(s, seller, buyer, tileId, fi, price) {
  const t = s.tiles[tileId];
  need(t && seller !== buyer && isInt(price), 'That deal is not valid.');
  need(!s.sold.includes(saleKey(t, fi)), 'That was already sold this round.');
  if (fi == null) {
    need(t.owner === seller && !t.floors.length, 'That is not an empty lot you can trade.');
    need(price >= halfLand(t), `The price must be at least $${halfLand(t)}K.`);
  } else {
    const f = t.floors[fi];
    need(f && f.owner === seller, 'That floor belongs to someone else.');
    need(price >= halfFloor(fi), `The price must be at least $${halfFloor(fi)}K.`);
    need(s.pieces[buyer][f.type] > 0, `${s.names[buyer]} has no ${TYPES[f.type]} piece left.`);
  }
  return saleFeeLine(s, buyer, seller);
}

// ---------- actions ----------
export function act(state, p, a) {
  const s = structuredClone(state);
  need(isInt(p) && p >= 0 && p < s.n, 'Unknown player.');
  need(a && typeof a === 'object', 'Unknown action.');
  if (a.t === 'refuse') {
    need(isInt(a.who) && a.who >= 0 && a.who < s.n && a.who !== p, 'Unknown player.');
    s.refuse[p][a.who] = !!a.on;
    return s;
  }
  need(s.phase !== 'over', 'The game is over.');
  const h = HANDLERS[s.phase];
  h(s, p, a);
  return s;
}

const HANDLERS = {
  place(s, p, a) {
    need(p === s.cur, 'Not your turn.');
    need(a.t === 'place' && Array.isArray(a.cells), 'Place a land tile first.');
    const want = JSON.stringify(a.cells);
    const cells = placements(s).find((c) => JSON.stringify(c) === want);
    need(cells, 'The tile does not fit there.');
    s.tiles.push({ id: s.tiles.length, sector: sectorAt(...cells[0]), size: 3, cells, owner: null, floors: [] });
    const placed = s.tiles.filter((t) => t.size === 3).length;
    if (placed < s.placeOrder.length) { s.cur = s.placeOrder[placed]; return; }
    note(s, `The city is ready. First to $${s.goal}K can call the audit.`, 'round');
    s.turn = 0;
    startTurn(s);
  },

  turn(s, p, a) {
    if (s.offer) return answerOffer(s, p, a);
    need(p === s.cur, 'Not your turn.');
    if (a.t === 'end') return nextTurn(s);
    if (a.t === 'offer') return makeOffer(s, p, a);
    need(s.actions > 0, 'You have no actions left.');
    const t = s.tiles[a.tile];
    switch (a.t) {
      case 'land': {
        need(t, 'Pick a lot.');
        const b = landBill(s, p, t); need(!b.why, b.why);
        payBill(s, p, b.lines); takeLand(s, p, t);
        note(s, `${s.names[p]} bought land in ${SECTORS[t.sector]}.`, 'land');
        break;
      }
      case 'build': {
        need(t && isInt(a.type) && TYPES[a.type], 'Pick a lot and a floor type.');
        const b = buildBill(s, p, t, a.type); need(!b.why, b.why);
        payBill(s, p, b.lines);
        if (t.owner == null) takeLand(s, p, t);
        const lvl = t.floors.length;
        const under = lvl ? t.floors[lvl - 1].cells : t.cells;
        const size = C.sizes[a.type];
        const cells = under.length === size ? under : a.end ? under.slice(-size) : under.slice(0, size);
        s.pieces[p][a.type]--;
        t.floors.push({ type: a.type, owner: p, cells, biz: null, marked: false });
        note(s, `${s.names[p]} built ${TYPES[a.type]} on floor ${lvl + 1} in ${SECTORS[t.sector]}.`, 'build');
        if (lvl === 2 && s.career[p] === 4) { s.cash[p] += C.players[s.n].entrepreneurBonus; note(s, `${s.names[p]} earned the Entrepreneur's 3rd floor bonus.`, 'money'); }
        if (finished(t)) note(s, `A building in ${SECTORS[t.sector]} is finished. Shares there are now worth $${shareValue(s, t.sector)}K.`, 'finish');
        break;
      }
      case 'open': {
        need(t && isInt(a.floor), 'Pick a floor.');
        const b = openBill(s, p, t, a.floor, !!a.license); need(!b.why, b.why);
        payBill(s, p, b.lines);
        t.floors[a.floor].biz = { owner: p, licensed: !!a.license };
        s.supply[t.sector] += C.sharesPerBusiness;
        note(s, `${s.names[p]} opened a business in ${SECTORS[t.sector]}${a.license ? '' : ' without a license'}.`, 'biz');
        break;
      }
      case 'buyStock': {
        need(isInt(a.sector) && (a.n === 1 || a.n === 2), 'Buy 1 or 2 shares.');
        const b = stockBill(s, p, a.sector, a.n); need(!b.why, b.why);
        payBill(s, p, b.lines);
        s.supply[a.sector] -= a.n; s.shares[p][a.sector] += a.n;
        note(s, `${s.names[p]} bought stock in ${SECTORS[a.sector]}.`, 'stock');
        break;
      }
      case 'sellStock': {
        need(s.sectors.includes(a.sector) && isInt(a.n) && a.n > 0 && a.n <= s.shares[p][a.sector], "You don't have that many shares.");
        s.cash[p] += a.n * sellShareValue(s, p, a.sector);
        s.supply[a.sector] += a.n; s.shares[p][a.sector] -= a.n;
        note(s, `${s.names[p]} sold stock in ${SECTORS[a.sector]}.`, 'stock');
        break;
      }
      case 'career': {
        need(isInt(a.career) && CAREERS[a.career] && holder(s, a.career) < 0, 'Someone already has that career.');
        payBill(s, p, [{ label: 'Change careers', cost: C.changeCareer }]);
        s.career[p] = a.career;
        note(s, `${s.names[p]} is now the ${CAREERS[a.career]}.`, 'career');
        break;
      }
      default: fail('Unknown action.');
    }
    spend(s);
  },

  tax(s, p, a) {
    need(s.ask.who.includes(p), 'Nothing to decide.');
    need(a.t === 'tax', 'Decide on your tax first.');
    if (a.halve) {
      const line = priceLine(s, p, 1, C.taxHelp, 'Tax help');
      payBill(s, p, [line]);
      s.ask.owe[p] = Math.floor(s.ask.owe[p] / 2);
    }
    s.ask.who = s.ask.who.filter((x) => x !== p);
    if (!s.ask.who.length) { finishTax(s); resume(s); }
  },

  hard(s, p, a) {
    const k = s.ask;
    need(p === k.p, 'Waiting for another player.');
    const opt = hardOptions(s);
    if (a.t === 'hardCash') { need(opt.cash, 'You cannot afford that.'); s.cash[p] -= C.hardTimesCash; note(s, `${s.names[p]} paid the bank $${C.hardTimesCash}K.`, 'bad'); }
    else if (a.t === 'hardShares') {
      need(Array.isArray(a.sectors) && a.sectors.length === 2, 'Pick 2 shares.');
      for (const sec of a.sectors) { need(s.sectors.includes(sec) && s.shares[p][sec] > 0, "You don't have that share."); s.shares[p][sec]--; s.supply[sec]++; }
      note(s, `${s.names[p]} gave up 2 shares.`, 'bad');
    } else if (a.t === 'hardClose') {
      const f = s.tiles[a.tile]?.floors[a.floor];
      need(f?.biz?.owner === p, 'That is not your business.');
      f.biz = null; note(s, `${s.names[p]} closed a business in ${SECTORS[s.tiles[a.tile].sector]}.`, 'bad');
    } else if (a.t === 'hardSell') {
      const o = opt.floors.find((f) => f.tile === a.tile && f.floor === a.floor);
      need(o, 'Nobody can buy that floor.');
      s.ask = { k: 'hardOffer', p, tile: a.tile, floor: a.floor, buyers: o.buyers, refused: k.refused };
      s.phase = 'hardOffer';
      return;
    } else fail('Choose what to give up.');
    resume(s);
  },

  hardOffer(s, p, a) {
    const k = s.ask;
    need(p === k.buyers[0], 'Waiting for another player.');
    need(a.t === 'answer', 'Answer the offer first.');
    const t = s.tiles[k.tile];
    if (a.yes) {
      const price = halfFloor(k.floor);
      need(s.cash[p] >= price, 'You cannot afford that.');
      s.cash[p] -= price; s.cash[k.p] += price; moveFloor(s, t, k.floor, p);
      note(s, `${s.names[k.p]} sold a floor in ${SECTORS[t.sector]} to ${s.names[p]} for $${price}K.`, 'deal');
      return resume(s);
    }
    k.buyers.shift();
    if (k.buyers.length) return;
    note(s, `Nobody wanted that floor. ${s.names[k.p]} must choose again.`);
    s.ask = { k: 'hard', p: k.p, refused: [...k.refused, saleKey(t, k.floor)] };
    s.phase = 'hard';
    if (!anyHard(hardOptions(s))) resume(s);
  },

  debt(s, p, a) {
    const k = s.ask;
    need(p === k.p, 'Waiting for another player.');
    const t = s.tiles[a.tile];
    need(a.t === 'debtSell' && t?.floors[a.floor]?.owner === p, 'Pick one of your floors to sell.');
    const half = halfFloor(a.floor);
    const r = holder(s, 3);
    k.tile = a.tile; k.floor = a.floor; k.bids = {};
    if (r >= 0 && r !== p && s.cash[r] >= half) { k.stage = 'realtor'; k.who = [r]; } else openBids(s);
    if (k.who.length) s.phase = 'bid'; else settleBids(s);
  },

  bid(s, p, a) {
    const k = s.ask;
    need(k.who.includes(p), 'Waiting for other players.');
    const half = halfFloor(k.floor);
    if (k.stage === 'realtor') {
      need(a.t === 'answer', 'Answer the offer first.');
      if (a.yes) { sellForDebt(s, p, half); return; }
      openBids(s);
      if (!k.who.length) settleBids(s);
      return;
    }
    need(a.t === 'bid' && isInt(a.amount) && a.amount >= 0, 'Enter a bid.');
    need(a.amount === 0 || a.amount >= half, `Bids start at $${half}K.`);
    need(a.amount <= s.cash[p], 'You cannot afford that.');
    k.bids[p] = a.amount;
    k.who = k.who.filter((x) => x !== p);
    if (!k.who.length) settleBids(s);
  },

  audit(s, p, a) {
    need(s.ask.who.includes(p), 'You already answered.');
    need(a.t === 'audit', 'Call the audit or pass.');
    if (a.call) s.ask.calls.push(p);
    s.ask.who = s.ask.who.filter((x) => x !== p);
    if (!s.ask.who.length) finishAudit(s);
  },
};

function spend(s) {
  s.actions--;
  if (s.actions <= 0 && !(s.career[s.cur] === 3 && s.deals < C.maxDeals && hasDeals(s))) nextTurn(s);
}
const hasDeals = (s) => s.offers < C.maxOffers && s.tiles.some((t) => t.owner != null);

// ---------- deals ----------
function makeOffer(s, p, a) {
  need(s.offers < C.maxOffers, 'No more offers this turn.');
  need(isInt(a.to) && a.to >= 0 && a.to < s.n && a.to !== p, 'Pick a player.');
  if (a.kind === 'career') {
    need(s.actions > 0, 'You have no actions left.');
    const extra = a.price || 0;
    need(isInt(extra) && extra >= 0, 'Enter a whole number.');
    need(s.cash[p] >= C.changeCareer + extra, `You need $${C.changeCareer + extra - s.cash[p]}K more.`);
    s.offer = { kind: 'career', from: p, to: a.to, price: extra };
  } else {
    need(a.kind === 'sell' || a.kind === 'buy', 'Unknown offer.');
    need(s.deals < C.maxDeals, 'You have made your deals for this turn.');
    need(s.actions > 0 || s.career[p] === 3, 'You have no actions left.');
    const fi = a.floor == null ? null : a.floor;
    const [seller, buyer] = a.kind === 'sell' ? [p, a.to] : [a.to, p];
    const fee = dealCheck(s, seller, buyer, a.tile, fi, a.price);
    if (buyer === p) need(s.cash[p] >= a.price + fee.cost, `You need $${a.price + fee.cost - s.cash[p]}K more.`);
    s.offer = { kind: a.kind, from: p, to: a.to, tile: a.tile, floor: fi, price: a.price };
  }
  s.offers++;
  note(s, `${s.names[p]} made an offer to ${s.names[a.to]}.`, 'deal');
}

function answerOffer(s, p, a) {
  const o = s.offer;
  if (a.t === 'cancel' && p === o.from) { s.offer = null; return endIfDone(s); }
  need(p === o.to, 'Waiting for an answer to an offer.');
  need(a.t === 'answer', 'Answer the offer first.');
  s.offer = null;
  if (!a.yes) { note(s, `${s.names[p]} said no.`, 'deal'); return endIfDone(s); }
  if (o.kind === 'career') {
    payBill(s, o.from, [{ label: 'Change careers', cost: C.changeCareer }, { label: 'Payment', cost: o.price, to: o.to, keep: o.price }]);
    [s.career[o.from], s.career[o.to]] = [s.career[o.to], s.career[o.from]];
    note(s, `${s.names[o.from]} and ${s.names[o.to]} swapped careers.`, 'career');
    return spend(s);
  }
  const [seller, buyer] = o.kind === 'sell' ? [o.from, o.to] : [o.to, o.from];
  const fee = dealCheck(s, seller, buyer, o.tile, o.floor, o.price);
  payBill(s, buyer, [{ label: 'Price', cost: o.price, to: seller, keep: o.price }, fee]);
  const t = s.tiles[o.tile];
  if (o.floor == null) t.owner = buyer; else moveFloor(s, t, o.floor, buyer);
  s.sold.push(saleKey(t, o.floor)); s.deals++;
  note(s, `${s.names[buyer]} bought ${o.floor == null ? 'a lot' : `floor ${o.floor + 1}`} in ${SECTORS[t.sector]} from ${s.names[seller]} for $${o.price}K.`, 'deal');
  if (s.career[o.from] === 3) endIfDone(s); else spend(s);
}
function endIfDone(s) {
  if (s.actions <= 0 && !(s.career[s.cur] === 3 && s.deals < C.maxDeals && hasDeals(s))) nextTurn(s);
}

// ---------- turn flow ----------
function startTurn(s) {
  s.phase = 'turn'; s.cur = (s.first + s.turn) % s.n;
  s.actions = C.actionsPerTurn; s.deals = 0; s.offers = 0; s.offer = null;
  if (s.round > 1) {
    const inc = incomeParts(s, s.cur).total;
    s.cash[s.cur] += inc; s.lastPay[s.cur] = inc;
    note(s, `${s.names[s.cur]} collected a $${inc}K paycheck.`, 'money');
  }
}
function nextTurn(s) {
  s.turn++;
  if (s.turn < s.n) return startTurn(s);
  s.phase = 'busy';
  const order = seats(s);
  s.queue = [...order.map((p) => ({ k: 'license', p })), { k: 'market' }, { k: 'audit' }, { k: 'next' }];
  resume(s);
}
const seats = (s) => Array.from({ length: s.n }, (_, i) => (s.first + i) % s.n);

// Runs queued end-of-round steps until a player has to decide something.
function resume(s) {
  s.ask = null; s.phase = 'busy';
  while (s.phase === 'busy' && s.queue.length) {
    const q = s.queue.shift();
    if (q.k === 'license') {
      const u = s.tiles.reduce((a, t) => a + t.floors.filter((f) => f.biz && f.biz.owner === q.p && !f.biz.licensed).length, 0);
      if (u) charge(s, q.p, u * C.unlicensedTax, 'the license check');
    } else if (q.k === 'charge') charge(s, q.p, q.amount, q.why);
    else if (q.k === 'market') market(s);
    else if (q.k === 'audit') {
      if (s.round >= C.auditFromRound) { s.phase = 'audit'; s.ask = { k: 'audit', who: seats(s), calls: [] }; }
    } else if (q.k === 'next') nextRound(s);
  }
}

function market(s) {
  const c = s.market.shift();
  s.discard.push(c);
  if (!s.deck.length) { s.deck = shuffle(s, s.discard); s.discard = []; }
  s.market.push(s.deck.shift());
  s.slump = null;
  s.lastCard = c;
  if (c.k === 'boom') {
    note(s, `Boom in ${SECTORS[c.sector]}!`, 'boom');
    for (const t of s.tiles) if (t.sector === c.sector && finished(t)) for (const f of t.floors) {
      s.cash[f.owner] += f.type === 3 && f.biz ? C.boom.hotel : C.boom.floor;
      if (f.biz) s.cash[f.biz.owner] += C.boom.business;
    }
    for (let p = 0; p < s.n; p++) s.cash[p] += s.shares[p][c.sector] * shareValue(s, c.sector) / 2;
  } else if (c.k === 'slump') {
    s.slump = c.sector;
    note(s, `Slump in ${SECTORS[c.sector]}. Businesses there pay nothing next time.`, 'bad');
  } else if (c.k === 'tax') {
    note(s, 'Tax Day! Everyone owes half of their last paycheck.', 'bad');
    const owe = s.lastPay.map((v, p) => { const t = Math.floor(v / 2); return s.career[p] === 1 ? Math.floor(t / 2) : t; });
    const who = seats(s).filter((p) => {
      if (s.career[p] === 1) return false;
      const fee = priceLine(s, p, 1, C.taxHelp, '').cost;
      return s.cash[p] >= fee && Math.floor(owe[p] / 2) + fee < owe[p];
    });
    s.ask = { k: 'tax', who, owe }; s.phase = 'tax';
    if (!who.length) finishTax(s);
  } else {
    const score = (p) => s.tiles.reduce((a, t) => a + t.floors.reduce((b, f) => b + (f.owner === p) + (f.biz?.owner === p), 0), 0);
    const max = Math.max(...s.lastPay);
    if (!max) { note(s, 'Hard Times, but nobody has a paycheck yet.'); return; }
    const p = seats(s).filter((q) => s.lastPay[q] === max).sort((a, b) => score(b) - score(a))[0];
    note(s, `Hard Times for ${s.names[p]}, who has the biggest paycheck.`, 'bad');
    s.ask = { k: 'hard', p, refused: [] };
    if (anyHard(hardOptions(s))) s.phase = 'hard'; else { note(s, `${s.names[p]} has nothing to give up.`); s.ask = null; }
  }
}

function finishTax(s) {
  const { owe } = s.ask;
  s.queue.unshift(...seats(s).filter((p) => owe[p] > 0).map((p) => ({ k: 'charge', p, amount: owe[p], why: 'Tax Day' })));
  s.ask = null; s.phase = 'busy';
}

export function hardOptions(s) {
  const { p, refused = [] } = s.ask;
  const r = holder(s, 3);
  const order = seats(s).filter((q) => q !== p).sort((a, b) => (b === r) - (a === r));
  const floors = [], biz = [];
  for (const t of s.tiles) t.floors.forEach((f, fi) => {
    if (f.owner === p && !refused.includes(saleKey(t, fi))) {
      const buyers = order.filter((q) => s.pieces[q][f.type] > 0 && s.cash[q] >= halfFloor(fi));
      if (buyers.length) floors.push({ tile: t.id, floor: fi, price: halfFloor(fi), buyers });
    }
    if (f.biz?.owner === p) biz.push({ tile: t.id, floor: fi });
  });
  return { cash: s.cash[p] >= C.hardTimesCash, shares: s.shares[p].reduce((a, b) => a + b, 0) >= 2, biz, floors };
}
const anyHard = (o) => o.cash || o.shares || o.biz.length > 0 || o.floors.length > 0;

// Takes money a player must pay. If they are short, they start selling.
function charge(s, p, amount, why) {
  if (s.cash[p] >= amount) { s.cash[p] -= amount; note(s, `${s.names[p]} paid $${amount}K for ${why}.`, 'bad'); return; }
  s.ask = { k: 'debt', p, owe: amount, why, bids: {}, who: [] };
  note(s, `${s.names[p]} can't cover ${why} and has to sell.`, 'bad');
  debtStep(s);
}
function debtStep(s) {
  const k = s.ask, p = k.p;
  if (s.cash[p] < k.owe && s.tiles.some((t) => t.floors.some((f) => f.owner === p))) { s.phase = 'debt'; return false; }
  for (const t of s.tiles) if (s.cash[p] < k.owe && t.owner === p && !t.floors.length) { t.owner = null; s.cash[p] += 2; note(s, `${s.names[p]} returned land in ${SECTORS[t.sector]}.`, 'bad'); }
  while (s.cash[p] < k.owe) {
    const sec = s.sectors.filter((x) => s.shares[p][x] > 0).sort((a, b) => shareValue(s, a) - shareValue(s, b))[0];
    if (sec == null) break;
    s.shares[p][sec]--; s.supply[sec]++; s.cash[p] += sellShareValue(s, p, sec);
  }
  const paid = Math.min(s.cash[p], k.owe);
  s.cash[p] -= paid;
  note(s, `${s.names[p]} paid $${paid}K for ${k.why}.`, 'bad');
  s.ask = null; s.phase = 'busy';
  return true;
}
function openBids(s) {
  const k = s.ask;
  k.stage = 'auction';
  k.who = seats(s).filter((q) => q !== k.p && s.cash[q] >= halfFloor(k.floor));
}
function settleBids(s) {
  const k = s.ask;
  const best = seats(s).filter((q) => k.bids[q] > 0).sort((a, b) => k.bids[b] - k.bids[a])[0];
  if (best != null) return sellForDebt(s, best, k.bids[best]);
  const rich = seats(s).filter((q) => q !== k.p).sort((a, b) => s.cash[b] - s.cash[a])[0];
  sellForDebt(s, rich, Math.min(s.cash[rich], halfFloor(k.floor)));
}
function sellForDebt(s, buyer, price) {
  const k = s.ask, t = s.tiles[k.tile];
  s.cash[buyer] -= price; s.cash[k.p] += price;
  moveFloor(s, t, k.floor, buyer);
  note(s, `${s.names[buyer]} bought floor ${k.floor + 1} in ${SECTORS[t.sector]} from ${s.names[k.p]} for $${price}K.`, 'deal');
  if (debtStep(s)) resume(s);
}

function finishAudit(s) {
  const calls = seats(s).filter((p) => s.ask.calls.includes(p));
  for (const p of calls) {
    if (worth(s, p) >= s.goal) { note(s, `${s.names[p]} called the audit and was right!`, 'finish'); return finish(s, p); }
    const fine = Math.min(C.wrongAudit, s.cash[p]);
    s.cash[p] -= fine;
    note(s, `${s.names[p]} called the audit too early and paid $${fine}K.`, 'bad');
  }
  resume(s);
}
function nextRound(s) {
  s.history.push(Array.from({ length: s.n }, (_, p) => worth(s, p)));
  if (s.round >= C.maxRounds) return finish(s, null);
  s.round++; s.first = (s.first + 1) % s.n; s.turn = 0; s.sold = [];
  note(s, `Round ${s.round} begins.`, 'round');
  startTurn(s);
}
function finish(s, caller) {
  const final = Array.from({ length: s.n }, (_, p) => ({ p, ...worthParts(s, p) }));
  final.sort((a, b) => b.total - a.total || b.cash - a.cash);
  if (caller != null) s.history.push(Array.from({ length: s.n }, (_, p) => worth(s, p)));
  s.over = { caller, winner: final[0].p, final };
  s.phase = 'over'; s.ask = null; s.queue = [];
  note(s, `${s.names[final[0].p]} wins with $${final[0].total}K!`, 'finish');
}

// Players the game is waiting for right now.
export function waiting(s) {
  switch (s.phase) {
    case 'place': return [s.cur];
    case 'turn': return [s.offer ? s.offer.to : s.cur];
    case 'tax': case 'audit': case 'bid': return [...s.ask.who];
    case 'hard': case 'debt': return [s.ask.p];
    case 'hardOffer': return [s.ask.buyers[0]];
    default: return [];
  }
}

// ---------- what each screen is allowed to see ----------
export function view(s, p) {
  const over = s.phase === 'over';
  const v = {
    n: s.n, names: s.names, round: s.round, maxRounds: C.maxRounds, first: s.first, cur: s.cur, phase: s.phase, goal: s.goal,
    sectors: s.sectors, career: s.career, lastPay: s.lastPay, pieces: s.pieces, supply: s.supply, slump: s.slump,
    actions: s.actions, deals: s.deals, offersLeft: C.maxOffers - s.offers, market: s.market, lastCard: s.lastCard || null, log: s.log.slice(-60),
    tiles: s.tiles, waiting: waiting(s), over: over ? s.over : null, history: over ? s.history : null,
    values: SECTORS.map((_, i) => shareValue(s, i)),
    tolls: s.sectors.map((sec) => ({ sector: sec, owner: tollOwner(s, sec, -1) })),
  };
  if (s.ask) {
    const { k, p: who, tile, floor, stage, owe, why } = s.ask;
    v.ask = { k, p: who, tile, floor, stage, why };
    if (k === 'debt') v.ask.owe = owe;
  }
  if (p == null) {
    if (s.offer) v.offer = { from: s.offer.from, to: s.offer.to };
    return v;
  }
  if (s.offer) v.offer = s.offer.from === p || s.offer.to === p ? { ...s.offer } : { from: s.offer.from, to: s.offer.to };
  v.me = { p, cash: s.cash[p], shares: s.shares[p], refuse: s.refuse[p], worth: worthParts(s, p), income: incomeParts(s, p) };
  if (v.offer && v.offer.kind && v.offer.kind !== 'career') {
    const o = s.offer, [seller, buyer] = o.kind === 'sell' ? [o.from, o.to] : [o.to, o.from];
    v.offer.fee = buyer === p ? saleFeeLine(s, buyer, seller).cost : null;
  }
  if (s.phase === 'place' && s.cur === p) v.placements = placements(s);
  if (s.phase === 'tax' && s.ask.who.includes(p)) v.ask.mine = { owe: s.ask.owe[p], fee: priceLine(s, p, 1, C.taxHelp, 'Tax help') };
  if (s.phase === 'hard' && s.ask.p === p) v.ask.options = hardOptions(s);
  if (s.phase === 'turn') {
    v.bills = {
      land: s.tiles.map((t) => landBill(s, p, t)),
      build: s.tiles.map((t) => TYPES.map((_, y) => buildBill(s, p, t, y))),
      open: s.tiles.flatMap((t) => t.floors.map((f, fi) => ({ tile: t.id, floor: fi, plain: openBill(s, p, t, fi, false), licensed: openBill(s, p, t, fi, true) }))
        .filter((o) => o.plain.cost != null)),
      stock: s.sectors.map((sec) => ({ sector: sec, one: stockBill(s, p, sec, 1), two: stockBill(s, p, sec, 2), sell: sellShareValue(s, p, sec) })),
    };
    v.sold = s.sold;
  }
  return v;
}
