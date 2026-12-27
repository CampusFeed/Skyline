import { $, esc, money, post, connect, cardText, store } from '/common.js';

const { SECTORS, TYPES, CAREERS, config: C } = await (await fetch('/info')).json();
const PERK = [
  'You build floors at wholesale and earn when others build.',
  'You earn interest on cash, pay half tax, and sell tax help.',
  'You pay no broker fee, sell shares at full value, and earn when others buy.',
  'You get cheap land, free deals, and earn when others trade.',
  'You open businesses cheaply and get a bonus for every 3rd floor you build.',
  'Your licenses are free and you sell them to others.',
];
const ABOUT = ['Steady pay. No business needed.', 'The business inside earns more.', 'Pays more with a business inside.', 'Big bonus in a boom with a business inside.'];
let token = store.get('sky-token'), S = null, G = null, tab = 'play', sheet = null, busy = false, stop = null, err = '', wasMine = false, askKey = '', find = '';
let form = { name: store.get('sky-name') || '', code: (new URLSearchParams(location.search).get('room') || '').toUpperCase(), color: null };
let place = null;
const seat = (p) => S.seats[p], nm = (p) => (p === S.you ? 'You' : esc(seat(p).name));
const chip = (p) => `<span class="chip" style="background:var(--p${seat(p).color})"></span>`;
const mineTurn = () => G.phase === 'turn' && G.cur === S.you && !G.offer;

start();
function start() {
  stop?.();
  stop = connect(token, (s) => { s.got = Date.now(); S = s; G = s.game || null; update(); }, (ok) => { $('offline').hidden = ok; });
}
function toast(m) { $('toast').textContent = m; $('toast').hidden = false; clearTimeout(toast.t); toast.t = setTimeout(() => { $('toast').hidden = true; }, 3500); }

async function send(action) {
  if (busy) return;
  busy = true;
  try { await post('act', { token, version: S.version, action }); sheet = null; if (action.t !== 'refuse') navigator.vibrate?.(15); }
  catch (e) { toast(e.message); }
  busy = false; draw();
}

function update() {
  if (S.you < 0) { $('app').hidden = true; $('join').hidden = false; sheet = null; drawSheet(); return joinPage(); }
  $('join').hidden = true; $('app').hidden = false;
  const mine = G && G.waiting.includes(S.you);
  if (mine && !wasMine) navigator.vibrate?.([60, 60, 60]);
  wasMine = mine;
  const k = G ? `${G.phase}${G.ask ? JSON.stringify([G.ask.tile, G.ask.floor, G.ask.p]) : ''}${G.offer ? JSON.stringify(G.offer) : ''}${G.round}` : '';
  if (k !== askKey) { askKey = k; sheet = null; }
  draw();
}

// ---------- joining ----------
function joinPage() {
  if (document.activeElement?.id === 'nm' || document.activeElement?.id === 'cd') return;
  const used = S.seats.map((s) => s.color);
  if (form.color == null || used.includes(form.color)) form.color = [0, 1, 2, 3, 4, 5].find((c) => !used.includes(c));
  $('join').innerHTML = S.started ? '<h1>Skyline</h1><p>A game is already being played. You can join the next one.</p>' : `<h1>Skyline</h1>
    <label for="nm">Your name</label><input id="nm" type="text" maxlength="14" autocomplete="off" value="${esc(form.name)}">
    <label for="cd">Room code on the big screen</label><input id="cd" type="text" maxlength="4" autocapitalize="characters" autocomplete="off" value="${esc(form.code)}">
    <label>Your color</label><div class="colors">${['Orange', 'Green', 'Gold', 'Pink', 'Purple', 'Blue'].map((n, c) => `<button data-a="color" data-c="${c}" aria-label="${n}" aria-pressed="${form.color === c}" style="background:var(--p${c})" ${used.includes(c) ? 'disabled' : ''}></button>`).join('')}</div>
    <p style="color:var(--warn);min-height:1.5em;margin:12px 0" role="alert">${esc(err)}</p><button class="go wide" data-a="join">Join game</button>`;
}
document.addEventListener('input', (e) => {
  if (e.target.id === 'nm') form.name = e.target.value;
  if (e.target.id === 'cd') form.code = e.target.value.toUpperCase();
  if (e.target.id === 'find') { find = e.target.value; $('found').innerHTML = rulesList(); }
});
document.addEventListener('change', (e) => { if (e.target.dataset.refuse) send({ t: 'refuse', who: +e.target.dataset.refuse, on: e.target.checked }); });

// ---------- main screens ----------
function draw() {
  if (!S || S.you < 0) return;
  head(); tabs();
  const y = scrollY;
  if (!(tab === 'rules' && document.activeElement?.id === 'find')) $('view').innerHTML = !G ? lobby() : { play: playTab, mine: mineTab, city: cityTab, deals: dealsTab, rules: rulesTab }[tab]();
  scrollTo(0, y);
  drawSheet();
}
function lobby() {
  return `<h2>You're in</h2><p>Watch the big screen. The game starts when the host presses Start.</p><div class="list" style="margin-top:14px">${S.seats.map((s, i) => `<div class="it">${chip(i)}<div><b>${nm(i)}</b></div></div>`).join('')}</div>`;
}
function head() {
  if (!G) { $('head').innerHTML = `<div class="cash"><b>${esc(seat(S.you).name)}</b></div>`; return; }
  const me = G.me, w = G.waiting, mine = w.includes(S.you);
  let t;
  if (G.over) t = G.over.winner === S.you ? 'You won!' : `${nm(G.over.winner)} won`;
  else if (seat(S.you).takenOver) t = 'The computer is playing for you';
  else if (mineTurn()) t = G.actions ? `Your turn: ${G.actions} action${G.actions > 1 ? 's' : ''} left` : 'Your turn: deals only';
  else if (mine) t = G.phase === 'place' ? 'Place a land tile' : 'You need to decide';
  else if (G.phase === 'turn') t = G.offer ? `Waiting for ${nm(G.offer.to)} to answer an offer` : `${nm(G.cur)} is playing`;
  else t = `Waiting for ${w.map(nm).join(', ')}`;
  $('head').innerHTML = `<div class="cash num"><b>${money(me.cash)}</b><span><strong>${CAREERS[G.career[S.you]]}</strong>Round ${G.round}, goal ${money(G.goal)}</span></div>
    <p class="perk">${PERK[G.career[S.you]]}</p><div class="turnbar ${mine ? 'me' : ''}">${t}</div>`;
}
function tabs() {
  $('tabs').innerHTML = [['play', 'Play'], ['mine', 'My stuff'], ['city', 'City'], ['deals', 'Deals'], ['rules', 'Rules']]
    .map(([k, n]) => `<button data-a="tab" data-k="${k}" ${tab === k ? 'aria-current="page"' : ''}>${n}</button>`).join('');
}
const item = (a, title, sub, amt, off) => `<button class="it" ${a} ${off ? 'disabled' : ''}><div><b>${title}</b><small>${off || sub || ''}</small></div>${amt != null ? `<span class="amt num">${amt}</span>` : ''}</button>`;
const why = () => (G.over ? 'The game is over' : !mineTurn() ? 'Wait for your turn' : !G.actions ? 'No actions left' : '');

function playTab() {
  if (G.over) return endView();
  const w = why(), me = G.me;
  const canBuild = G.bills?.build.some((r) => r.some((b) => !b.why)) || G.bills?.land.some((b) => !b.why);
  const opens = (G.bills?.open || []), free = opens.filter((o) => !o.plain.why);
  let h = '';
  if (G.phase === 'place' && G.cur === S.you) return `<h2>Lay out the city</h2><p style="margin-bottom:12px">Each sector gets one 3-square tile. Tap a square to see where one fits. Tap again to turn it.</p>${map()}<div style="margin-top:14px"><button class="go wide" data-a="placeIt" ${place ? '' : 'disabled'}>Place it here</button></div>`;
  h += `<h2>Your actions</h2><div class="list">
    ${item('data-a="tab" data-k="city"', 'Buy land or build', 'Pick a lot on the city map', null, w || (canBuild ? '' : 'Nothing you can afford right now'))}
    ${item('data-a="opens"', 'Open a business', `${free.length} open floor${free.length === 1 ? '' : 's'} you can use`, null, w || (free.length ? '' : opens.length ? opens[0].plain.why : 'No finished building has a free floor for you'))}
    ${item('data-a="stock"', 'Buy or sell stock', 'Up to 2 shares per action', null, w)}
    ${item('data-a="tab" data-k="deals"', 'Make a deal', 'Buy or sell a floor or lot', null, G.over || !mineTurn() ? 'Wait for your turn' : '')}
    ${item('data-a="careers"', 'Change careers', `Costs ${money(C.changeCareer)}`, null, w || (me.cash < C.changeCareer ? `You need ${money(C.changeCareer - me.cash)} more` : ''))}
  </div>`;
  if (mineTurn()) h += '<button class="wide" style="margin-top:12px" data-a="endAsk">End turn</button>';
  h += `<h2>Coming up</h2><div class="list">${G.market.map((c, i) => { const [a, b] = cardText(c, SECTORS); return `<div class="it"><div><b>${a}</b><small>${i ? 'Next round' : 'End of this round'}. ${b}</small></div></div>`; }).join('')}</div>
    <h2>What happened</h2><div class="feed">${[...G.log].reverse().slice(0, 12).map((l) => `<p>${esc(l.text)}</p>`).join('')}</div>`;
  return h;
}
const dl = (rows) => `<dl class="num">${rows.filter(Boolean).map(([a, b]) => `<div><dt>${a}</dt><dd>${b}</dd></div>`).join('')}</dl>`;
function mineTab() {
  const me = G.me, i = me.income, w = me.worth, p = S.you;
  const fl = G.tiles.flatMap((t) => t.floors.map((f, h) => ({ t, f, h })));
  const mine = fl.filter((o) => o.f.owner === p), biz = fl.filter((o) => o.f.biz?.owner === p), lots = G.tiles.filter((t) => t.owner === p);
  const where = (o) => `Floor ${o.h + 1}, ${SECTORS[o.t.sector]}`;
  return `<h2>Next paycheck: ${money(i.total)}</h2>${dl([['Floors', money(i.floors)], ['Businesses', money(i.businesses)], ['Shares', money(i.shares)], i.topUp && ['Raised to the minimum', money(i.topUp)], G.career[p] === 1 && ['Interest', money(i.interest)]])}
    ${w ? `<h2>Net worth: ${money(w.total)}</h2>${dl([['Cash', money(w.cash)], ['Shares', money(w.shares)], ['Floors', money(w.floors)], ['Businesses', money(w.businesses)], ['Land', money(w.land)], ['Buildings', money(w.buildings)]])}` : ''}
    <h2>Shares</h2>${dl(G.sectors.map((s) => [SECTORS[s], `${me.shares[s]} at ${money(G.values[s])}`]))}
    <h2>Unused pieces</h2>${dl(TYPES.map((t, y) => [`${t}, ${C.sizes[y]} squares`, G.pieces[p][y]]))}
    <h2>Your floors</h2>${mine.length ? dl(mine.map((o) => [where(o), `${TYPES[o.f.type]}${o.t.floors.length < 4 ? ', not finished' : o.f.type && !o.f.biz ? ', needs a business' : ''}`])) : '<p class="soft">None yet.</p>'}
    <h2>Your businesses</h2>${biz.length ? dl(biz.map((o) => [where(o), o.f.biz.licensed ? 'Licensed' : 'No license']))  : '<p class="soft">None yet.</p>'}
    <h2>Your land</h2>${lots.length ? dl(lots.map((t) => [`${SECTORS[t.sector]}, ${t.size} squares`, t.floors.length ? `${t.floors.length} of 4 floors` : 'Empty'])) : '<p class="soft">None yet.</p>'}`;
}
const secAt = (x, y) => (x > 1 && x < 6 && y > 1 && y < 6 ? 0 : 1 + (x > 3) + 2 * (y > 3));
function map() {
  let h = '';
  const placing = G.phase === 'place' && G.cur === S.you, on = new Set((place || []).map(String));
  for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) {
    const s = secAt(x, y), open = G.sectors.includes(s), ok = placing && G.placements.some((c) => c.some((q) => q[0] === x && q[1] === y));
    h += `<button class="sq ${on.has(x + ',' + y) ? 'pick' : ''}" ${ok ? `data-a="sq" data-x="${x}" data-y="${y}"` : 'tabindex="-1" disabled'} aria-label="${SECTORS[s]} column ${x + 1} row ${y + 1}" style="opacity:1;grid-area:${y + 1}/${x + 1};background:${open ? `var(--s${s})` : '#b9c4be'};${placing && !ok ? 'filter:brightness(.86)' : ''}"></button>`;
  }
  for (const t of G.tiles) {
    const [a, b] = [t.cells[0], t.cells.at(-1)], vert = a[0] === b[0];
    h += `<button class="tile ${vert ? 'v' : ''} ${t.owner == null ? '' : 'own'}" data-a="tile" data-id="${t.id}" aria-label="${SECTORS[t.sector]} lot, ${t.size} squares, ${t.floors.length} floors" style="grid-area:${a[1] + 1}/${a[0] + 1}/${b[1] + 2}/${b[0] + 2};${t.owner == null ? '' : `border-color:var(--p${seat(t.owner).color})`}">${t.floors.map((f) => `<i style="background:var(--p${seat(f.owner).color})">${'ASOH'[f.type]}</i>`).join('')}</button>`;
  }
  return `<div class="map">${h}</div>`;
}
function cityTab() {
  return `<h2>Tap a lot</h2>${map()}<div class="legend">${S.seats.map((s, i) => `<span>${chip(i)} ${nm(i)}</span>`).join('')}</div>
    <p class="soft" style="font-size:14px;margin-top:8px">A apartments, S shops, O offices, H hotel. The first letter is floor 1.</p>
    <h2>Sectors</h2><div class="list">${G.sectors.map((s) => {
    const toll = G.tolls.find((t) => t.sector === s)?.owner;
    return `<div class="it" style="background:var(--s${s})"><div><b>${SECTORS[s]}</b><small style="color:inherit">${G.supply[s]} shares left${toll != null ? `. ${nm(toll)} ${toll === S.you ? 'charge' : 'charges'} a ${money(C.toll)} toll` : ''}${G.slump === s ? '. In a slump' : ''}</small></div><span class="amt">${money(G.values[s])}</span></div>`;
  }).join('')}</div>`;
}
function tradable(owner) {
  return G.tiles.flatMap((t) => [
    ...(t.owner != null && !t.floors.length && owner(t.owner) ? [{ t, h: null, who: t.owner }] : []),
    ...t.floors.map((f, h) => ({ t, f, h, who: f.owner })).filter((o) => owner(o.who)),
  ]).filter((o) => !(G.sold || []).includes(`${o.t.id}:${o.h == null ? 'lot' : o.h}`));
}
const label = (o) => (o.h == null ? `Empty lot, ${o.t.size} squares` : `${TYPES[o.f.type]}, floor ${o.h + 1}`);
function dealsTab() {
  const me = G.career[S.you] === 3;
  const off = !mineTurn() ? 'Wait for your turn' : G.deals >= C.maxDeals ? 'You have made your 2 deals' : !G.actions && !me ? 'No actions left' : G.offersLeft < 1 ? 'No more offers this turn' : '';
  const row = (o, k) => item(`data-a="deal" data-kind="${k}" data-id="${o.t.id}" data-h="${o.h ?? ''}"`, label(o), `${SECTORS[o.t.sector]}${k === 'buy' ? `, owned by ${nm(o.who)}` : ''}${o.h != null && o.t.floors.length < 4 ? ', not finished' : ''}`, null, k === 'buy' && o.h != null && !G.pieces[S.you][o.f.type] ? `You have no ${TYPES[o.f.type]} piece left` : off);
  const mine = tradable((x) => x === S.you), others = tradable((x) => x !== S.you);
  return `<p>${me ? 'Your deals are free and don\'t use an action.' : 'Each deal uses one action.'} You can make ${C.maxDeals} a turn.</p>
    <h2>Sell something</h2><div class="list">${mine.map((o) => row(o, 'sell')).join('') || '<p class="soft">You have nothing to sell yet.</p>'}</div>
    <h2>Buy from someone</h2><div class="list">${others.map((o) => row(o, 'buy')).join('') || '<p class="soft">Nobody owns anything yet.</p>'}</div>
    <h2>Refuse to sell your services</h2><p class="soft">Anyone you switch on pays the bank's higher price instead of buying from you.</p>${S.seats.map((s, i) => (i === S.you ? '' : `<label class="sw">${chip(i)} ${nm(i)}<input type="checkbox" data-refuse="${i}" ${G.me.refuse[i] ? 'checked' : ''}></label>`)).join('')}`;
}
const RULES = [
  ['The goal', () => `Have the highest net worth. When yours reaches ${money(G?.goal ?? 200)}, call the audit. If you're right, the game ends and the richest player wins, even if it isn't you. If you're wrong, you pay ${money(C.wrongAudit)}.`],
  ['Your turn', () => `Collect income, then take ${C.actionsPerTurn} actions. You can repeat an action. There are no loans.`],
  ['Income', () => 'Only finished buildings pay. Apartments pay $2K. Shops and hotels pay $2K and offices $3K with a business inside. A business pays $3K, or $4K in shops. Every 2 shares pay $1K. You always get at least $3K.'],
  ['Building', () => 'A building is finished at 4 floors. Each floor must fit on the one below, so 3 squares can\'t go on 2. The owner of floor 1 owns the building. Building on someone else\'s costs $2K extra.'],
  ['Tolls', () => 'Own 2 or more buildings in a sector and others pay you $2K to build or open a business there.'],
  ['Businesses', () => 'Open one in a free floor that someone else owns, in a finished building. Not in apartments. Each new business adds 2 shares to its sector.'],
  ['Licenses', () => 'You can only buy one when you open. Without it, that business costs you $1K at the end of every round.'],
  ['Stock', () => 'A share is worth $2K plus $2K for each finished building in its sector. You sell at half value, or full value if you are Finance.'],
  ['Careers', () => 'Your career makes one thing cheaper and pays you when others use it. Everyone can do everything.'],
  ['Deals', () => 'Trade a floor or empty lot for at least half its bank price. The buyer needs a spare piece of the same type and pays the sale fee.'],
  ['Boom', () => 'Finished buildings there pay $1K a floor and $1K a business. A hotel with a business pays $5K. Shares pay half their value.'],
  ['Slump', () => 'Businesses in that sector pay nothing at the next income.'],
  ['Tax Day', () => 'Pay half of your last paycheck. You can pay the Banker to halve it.'],
  ['Hard Times', () => 'The biggest paycheck must sell a floor at half price, give up 2 shares, close a business, or pay $8K.'],
  ['If you can\'t pay', () => 'You sell floors until you can. The Realtor gets first chance at half price, then others can bid.'],
  ['Net worth', () => 'Cash, shares at full value, half the bank price of your floors, and $2K for each business, lot and building.'],
];
const rulesList = () => RULES.filter(([t, f]) => (t + f()).toLowerCase().includes(find.toLowerCase())).map(([t, f]) => `<h2>${t}</h2><p>${f()}</p>`).join('') || '<p>No rule matches that.</p>';
function rulesTab() { return `<input id="find" type="text" placeholder="Search the rules" aria-label="Search the rules" value="${esc(find)}"><div class="rules" id="found" style="margin-top:16px">${rulesList()}</div>`; }
function endView() {
  return `<h2>Final net worth</h2>${dl(G.over.final.map((f) => [`${chip(f.p)} ${nm(f.p)}`, money(f.total)]))}<p style="margin-top:14px">The full breakdown is on the big screen.</p>`;
}

// ---------- pop-up sheets ----------
const billRows = (b) => dl([...b.lines.map((l) => [`${l.label}<br><small class="soft">${l.to != null ? `${nm(l.to)} ${l.to === S.you ? 'keep' : 'keeps'} ${money(l.keep)}` : esc(l.note || 'to the bank')}</small>`, money(l.cost)]), ['<b>Total</b>', money(b.cost)], ['Cash after', money(G.me.cash - b.cost)]]);
const two = (a, b) => `<div class="btns two">${a}${b}</div>`;
const cancel = '<button data-a="close">Cancel</button>';

function forced() {
  const p = S.you, a = G.ask;
  if (!G.waiting.includes(p) || G.phase === 'place' || seat(p).takenOver) return null;
  const secs = S.deadline ? `<span class="count num" id="count"></span>` : '';
  const yes = (t = 'Accept', dis) => two('<button data-a="no">No</button>', `<button class="go" data-a="yes" ${dis ? 'disabled' : ''}>${t}</button>`);
  const fl = (t, h) => `${TYPES[G.tiles[t].floors[h].type]}, floor ${h + 1} in ${SECTORS[G.tiles[t].sector]}${G.tiles[t].floors.length < 4 ? ' (not finished)' : ''}`;
  if (G.phase === 'turn' && G.offer) {
    const o = G.offer;
    if (o.kind === 'career') return `${secs}<h2>Swap careers?</h2><p>${nm(o.from)} wants to be the ${CAREERS[G.career[p]]} and make you the ${CAREERS[G.career[o.from]]}${o.price ? `, and will pay you ${money(o.price)}` : ''}.</p>${yes('Swap')}`;
    const what = o.floor == null ? `an empty lot in ${SECTORS[G.tiles[o.tile].sector]}` : fl(o.tile, o.floor), cost = o.price + (o.fee || 0);
    const land = o.floor === 0 ? ' This includes the land and the building.' : '';
    if (o.kind === 'sell') return `${secs}<h2>Buy for ${money(cost)}?</h2><p>${nm(o.from)} is selling ${what}.${land}</p>${dl([['Price', money(o.price)], ['Sale fee', money(o.fee || 0)], ['Your cash', money(G.me.cash)]])}${yes(G.me.cash < cost ? "Can't afford it" : 'Buy it', G.me.cash < cost)}`;
    return `${secs}<h2>Sell for ${money(o.price)}?</h2><p>${nm(o.from)} wants to buy your ${what}.${land}</p>${yes('Sell it')}`;
  }
  if (G.phase === 'tax') { const m = a.mine, h = Math.floor(m.owe / 2); return `${secs}<h2>You owe ${money(m.owe)} tax</h2><p>Pay ${m.fee.to != null ? nm(m.fee.to) : 'the bank'} ${money(m.fee.cost)} and your tax drops to ${money(h)}. That's ${money(h + m.fee.cost)} in total.</p>${two(`<button data-a="tax">Pay ${money(m.owe)}</button>`, `<button class="go" data-a="tax" data-h="1">Pay ${money(h + m.fee.cost)}</button>`)}`; }
  if (G.phase === 'audit') return `${secs}<h2>Call the audit?</h2><p>${G.me.worth ? `Your net worth is ${money(G.me.worth.total)}. ` : ''}The goal is ${money(G.goal)}. ${G.me.worth && G.me.worth.total < G.goal ? `Calling now would cost you ${money(C.wrongAudit)}.` : 'If someone else is richer, they win.'}</p>${two(`<button data-a="audit" ${G.me.worth && G.me.worth.total < G.goal ? 'class="go"' : ''}>Pass</button>`, `<button data-a="audit" data-c="1" ${G.me.worth && G.me.worth.total < G.goal ? 'class="bad"' : 'class="go"'}>Audit!</button>`)}`;
  if (G.phase === 'hardOffer') { const c = C.floor[a.floor].bank / 2; return `${secs}<h2>Buy for ${money(c)}?</h2><p>${nm(a.p)} must sell ${fl(a.tile, a.floor)}.${a.floor === 0 ? ' This includes the land and the building.' : ''}</p>${yes('Buy it', G.me.cash < c)}`; }
  if (G.phase === 'bid') {
    const half = C.floor[a.floor].bank / 2, d = `<p>${nm(a.p)} can't pay a bill and is selling ${fl(a.tile, a.floor)}.${a.floor === 0 ? ' This includes the land and the building.' : ''}</p>`;
    if (a.stage === 'realtor') return `${secs}<h2>First chance: ${money(half)}</h2>${d}${yes('Buy it')}`;
    sheet ||= {}; sheet.bid ??= half; sheet.bid = Math.min(Math.max(half, sheet.bid), G.me.cash);
    return `${secs}<h2>Make a secret bid</h2>${d}<p>The highest bid wins. Bids start at ${money(half)}.</p>${stepper('bid', sheet.bid)}${two('<button data-a="bid" data-n="0">No bid</button>', `<button class="go" data-a="bid">Bid ${money(sheet.bid)}</button>`)}`;
  }
  if (G.phase === 'debt') return `<h2>Sell a floor</h2><p>You owe ${money(a.owe)} for ${esc(a.why)} and have ${money(G.me.cash)}. Pick a floor to sell. You'll get at least half its bank price if someone can pay.</p><div class="list">${tradable2().map((o) => item(`data-a="debt" data-id="${o.t.id}" data-h="${o.h}"`, label(o), SECTORS[o.t.sector], money(C.floor[o.h].bank / 2) + '+')).join('')}</div>`;
  if (G.phase === 'hard') {
    const o = a.options, sh = G.sectors.flatMap((s) => Array(G.me.shares[s]).fill(s)).sort((x, y) => G.values[x] - G.values[y]).slice(0, 2);
    return `<h2>Hard Times</h2><p>You have the biggest paycheck, so you must give something up.</p><div class="list">
      ${item('data-a="hardCash"', 'Pay the bank', '', money(C.hardTimesCash), o.cash ? '' : "You can't afford this")}
      ${item(`data-a="hardShares" data-s="${sh.join()}"`, 'Give up 2 shares', o.shares ? `Your 2 cheapest: ${sh.map((s) => SECTORS[s]).join(' and ')}` : '', o.shares ? money(G.values[sh[0]] + G.values[sh[1]]) : null, o.shares ? '' : "You don't have 2 shares")}
      ${o.floors.map((f) => item(`data-a="hardSell" data-id="${f.tile}" data-h="${f.floor}"`, `Sell ${TYPES[G.tiles[f.tile].floors[f.floor].type]}`, `Floor ${f.floor + 1}, ${SECTORS[G.tiles[f.tile].sector]}. You get half price if someone buys it`, '+' + money(f.price))).join('')}
      ${o.biz.map((f) => item(`data-a="hardClose" data-id="${f.tile}" data-h="${f.floor}"`, 'Close a business', `Floor ${f.floor + 1}, ${SECTORS[G.tiles[f.tile].sector]}`)).join('')}</div>`;
  }
  return null;
}
const tradable2 = () => G.tiles.flatMap((t) => t.floors.map((f, h) => ({ t, f, h }))).filter((o) => o.f.owner === S.you);
const stepper = (k, v) => `<div class="step num"><button data-a="step" data-k="${k}" data-d="-5" aria-label="5 less">−5</button><button data-a="step" data-k="${k}" data-d="-1" aria-label="1 less">−</button><b>${money(v)}</b><button data-a="step" data-k="${k}" data-d="1" aria-label="1 more">+</button><button data-a="step" data-k="${k}" data-d="5" aria-label="5 more">+5</button></div>`;

function chosen() {
  if (!sheet?.k) return null;
  const w = why();
  if (sheet.k === 'tile') {
    const t = G.tiles[sheet.id], lb = G.bills?.land[t.id];
    return `<h2>${SECTORS[t.sector]}, ${t.size} squares</h2><p>${t.owner == null ? 'Nobody owns this land.' : `${nm(t.owner)} ${t.owner === S.you ? 'own' : 'owns'} the ${t.floors.length ? 'building' : 'lot'}.`} ${t.floors.length ? `${t.floors.length} of 4 floors.` : ''}</p>
      ${t.floors.length ? dl([...t.floors].map((f, h) => [`${h + 1}. ${TYPES[f.type]}<br><small class="soft">${nm(f.owner)}</small>`, f.type === 0 ? '' : f.biz ? `${chip(f.biz.owner)} ${nm(f.biz.owner)}` : 'No business']).reverse()) : ''}
      ${t.floors.length < 4 && G.bills ? `<h2 style="margin-top:16px">Build floor ${t.floors.length + 1}</h2><div class="list">${TYPES.map((n, y) => { const b = G.bills.build[t.id][y]; return item(`data-a="build" data-y="${y}"`, `${n} <span class="soft">(${C.sizes[y]} squares, ${G.pieces[S.you][y]} left)</span>`, ABOUT[y], b.cost != null ? money(b.cost) : null, w || b.why); }).join('')}
      ${t.owner == null ? item('data-a="land"', 'Only buy the land', 'Hold it so nobody else can build', lb.cost != null ? money(lb.cost) : null, w || lb.why) : ''}</div>` : ''}
      ${t.floors.length === 4 && G.bills ? `<div class="list" style="margin-top:12px">${G.bills.open.filter((o) => o.tile === t.id).map((o) => item(`data-a="open" data-id="${o.tile}" data-h="${o.floor}"`, `Open a business on floor ${o.floor + 1}`, `${TYPES[t.floors[o.floor].type]}, earns ${money(t.floors[o.floor].type === 1 ? 4 : 3)} a turn`, money(o.plain.cost), w || o.plain.why)).join('')}</div>` : ''}
      <div class="btns"><button data-a="close">Close</button></div>`;
  }
  if (sheet.k === 'build') {
    const t = G.tiles[sheet.id], b = G.bills?.build[t.id][sheet.y]; if (!b?.lines) return null;
    const under = t.floors.length ? t.floors.at(-1).cells.length : t.size, slide = under > C.sizes[sheet.y];
    return `<h2>Build ${TYPES[sheet.y]}?</h2><p>Floor ${t.floors.length + 1} in ${SECTORS[t.sector]}.${t.floors.length === 3 ? ' This finishes the building.' : ''}</p>${billRows(b)}
      ${slide ? `<div class="split" style="margin-top:12px"><button data-a="side" data-e="0" ${sheet.end ? '' : 'class="go"'}>One end</button><button data-a="side" data-e="1" ${sheet.end ? 'class="go"' : ''}>Other end</button></div>` : ''}
      ${two('<button data-a="back">Back</button>', `<button class="go" data-a="doBuild" ${b.why || w ? 'disabled' : ''}>Pay ${money(b.cost)}</button>`)}`;
  }
  if (sheet.k === 'land') { const b = G.bills?.land[sheet.id]; if (!b?.lines) return null; return `<h2>Buy this land?</h2>${billRows(b)}${two(cancel, `<button class="go" data-a="doLand" ${b.why || w ? 'disabled' : ''}>Pay ${money(b.cost)}</button>`)}`; }
  if (sheet.k === 'opens') return `<h2>Open a business</h2><p>Pick a floor. Prices don't include a license.</p><div class="list">${(G.bills?.open || []).map((o) => { const t = G.tiles[o.tile], f = t.floors[o.floor]; return item(`data-a="open" data-id="${o.tile}" data-h="${o.floor}"`, `${TYPES[f.type]} in ${SECTORS[t.sector]}`, `Floor ${o.floor + 1}, owned by ${nm(f.owner)}. Earns ${money(f.type === 1 ? 4 : 3)} a turn`, money(o.plain.cost), w || o.plain.why); }).join('')}</div><div class="btns"><button data-a="close">Close</button></div>`;
  if (sheet.k === 'open') {
    const o = G.bills?.open.find((x) => x.tile === sheet.id && x.floor === sheet.h); if (!o) return null;
    const b = sheet.lic ? o.licensed : o.plain;
    return `<h2>Open a business?</h2><p>${TYPES[G.tiles[sheet.id].floors[sheet.h].type]}, floor ${sheet.h + 1} in ${SECTORS[G.tiles[sheet.id].sector]}.</p>
      <label class="sw"><span>Buy a license<br><small class="soft" style="font-weight:400">Without one, you pay ${money(C.unlicensedTax)} every round</small></span><input type="checkbox" data-a="lic" ${sheet.lic ? 'checked' : ''}></label>
      ${billRows(b)}${b.why ? `<p style="color:var(--warn);margin-top:10px">${esc(b.why)}</p>` : ''}${two(cancel, `<button class="go" data-a="doOpen" ${b.why || w ? 'disabled' : ''}>Pay ${money(b.cost)}</button>`)}`;
  }
  if (sheet.k === 'stock') return `<h2>Stock</h2><p>Every 2 shares pay $1K a turn. You sell at ${G.career[S.you] === 2 ? 'full' : 'half'} value.</p><div class="list">${(G.bills?.stock || []).map((k) => {
    const have = G.me.shares[k.sector];
    return `<div class="it" style="background:var(--s${k.sector});flex-wrap:wrap"><div style="flex-basis:100%"><b>${SECTORS[k.sector]}: ${money(G.values[k.sector])} a share</b><small style="color:inherit">You have ${have}. ${G.supply[k.sector]} left to buy.</small></div>
      <div class="split" style="flex-basis:100%"><button data-a="buyS" data-s="${k.sector}" data-n="1" ${w || k.one.why ? 'disabled' : ''}>${k.one.cost != null ? 'Buy 1, ' + money(k.one.cost) : 'None left'}</button><button data-a="buyS" data-s="${k.sector}" data-n="2" ${w || k.two.why ? 'disabled' : ''}>${k.two.cost != null ? 'Buy 2, ' + money(k.two.cost) : k.one.cost != null ? 'Only 1 left' : 'None left'}</button>
      ${have ? `<button data-a="sellS" data-s="${k.sector}" ${w ? 'disabled' : ''} style="grid-column:1/-1">Sell for ${money(k.sell)} each</button>` : ''}</div></div>`;
  }).join('')}</div><div class="btns"><button data-a="close">Close</button></div>`;
  if (sheet.k === 'buyS') { const k = G.bills?.stock.find((x) => x.sector === sheet.s), b = sheet.n === 2 ? k?.two : k?.one; if (!b?.lines) return null; return `<h2>Buy ${sheet.n} ${SECTORS[sheet.s]} share${sheet.n > 1 ? 's' : ''}?</h2>${billRows(b)}${two(cancel, `<button class="go" data-a="doBuyS" ${b.why || w ? 'disabled' : ''}>Pay ${money(b.cost)}</button>`)}`; }
  if (sheet.k === 'sellS') { const k = G.bills?.stock.find((x) => x.sector === sheet.s); if (!k) return null; const have = G.me.shares[sheet.s]; sheet.n = Math.min(Math.max(1, sheet.n), have); return `<h2>Sell ${SECTORS[sheet.s]} shares</h2><p>You have ${have}.</p><div class="step num"><button data-a="step" data-k="n" data-d="-1" aria-label="One less">−</button><b>${sheet.n}</b><button data-a="step" data-k="n" data-d="1" aria-label="One more">+</button></div>${two(cancel, `<button class="go" data-a="doSellS" ${w || !have ? 'disabled' : ''}>Get ${money(sheet.n * k.sell)}</button>`)}`; }
  if (sheet.k === 'careers') {
    const taken = G.career;
    return `<h2>Change careers</h2><p>Costs ${money(C.changeCareer)}. Swapping needs the other player to agree, and you can add money to convince them.</p>
      <p style="margin-bottom:0">Extra payment for a swap</p>${stepper('extra', sheet.extra)}
      <div class="list">${CAREERS.map((c, i) => { const h = taken.indexOf(i); if (h === S.you) return ''; const cost = C.changeCareer + (h >= 0 ? sheet.extra : 0); return item(h < 0 ? `data-a="take" data-c="${i}"` : `data-a="swap" data-to="${h}"`, c, h < 0 ? 'Free to take' : `Ask ${nm(h)} to swap`, money(cost), w || (G.me.cash < cost ? `You need ${money(cost - G.me.cash)} more` : '')); }).join('')}</div><div class="btns"><button data-a="close">Close</button></div>`;
  }
  if (sheet.k === 'deal') {
    const t = G.tiles[sheet.id], h = sheet.h, min = h == null ? C.land[t.size] / 2 : C.floor[h].bank / 2, sell = sheet.kind === 'sell';
    sheet.price = Math.max(min, sheet.price ?? min * 2);
    const who = sell ? S.seats.map((_, i) => i).filter((i) => i !== S.you) : [h == null ? t.owner : t.floors[h].owner];
    if (!who.includes(sheet.to)) sheet.to = sell ? null : who[0];
    const o = { t, h, f: h == null ? null : t.floors[h] };
    const r = G.career.indexOf(3), feeFree = G.career[S.you] === 3 || (sheet.to != null && G.career[sheet.to] === 3);
    return `<h2>${sell ? 'Sell' : 'Buy'} ${label(o)}</h2><p>${SECTORS[t.sector]}. The lowest price allowed is ${money(min)}.${h === 0 ? ' Includes the land and the building.' : ''} ${feeFree ? 'No sale fee.' : `The buyer also pays a sale fee${r >= 0 ? ` to ${nm(r)}` : ''}.`}</p>${stepper('price', sheet.price)}
      ${sell ? `<div class="list">${who.map((i) => item(`data-a="to" data-i="${i}" aria-pressed="${sheet.to === i}" ${sheet.to === i ? 'style="border-color:var(--go);border-width:3px"' : ''}`, `${chip(i)} ${nm(i)}`, CAREERS[G.career[i]], null, h != null && !G.pieces[i][o.f.type] ? `Has no ${TYPES[o.f.type]} piece left` : '')).join('')}</div>` : ''}
      ${two(cancel, `<button class="go" data-a="doDeal" ${sheet.to == null ? 'disabled' : ''}>${sell && sheet.to == null ? 'Pick a buyer' : 'Send offer'}</button>`)}`;
  }
  if (sheet.k === 'end') return `<h2>End your turn?</h2><p>You still have ${G.actions} action${G.actions === 1 ? '' : 's'} left.</p>${two('<button data-a="close">Keep playing</button>', '<button class="go" data-a="end">End turn</button>')}`;
  return null;
}
function drawSheet() {
  const f = G && !G.over && S.you >= 0 ? forced() : null, h = f || (G && S.you >= 0 ? chosen() : null);
  $('sheet').hidden = $('shade').hidden = !h;
  if (h) { const y = $('sheet').scrollTop; $('sheet').innerHTML = h; $('sheet').scrollTop = y; tick(); }
  $('shade').dataset.a = f ? '' : 'close';
  if (!h && G?.offer && G.offer.from === S.you) { $('sheet').hidden = $('shade').hidden = false; $('sheet').innerHTML = `<h2>Offer sent</h2><p>Waiting for ${nm(G.offer.to)} to answer.</p><div class="btns"><button data-a="cancelOffer">Take it back</button></div>`; $('shade').dataset.a = ''; }
}
function tick() { const c = $('count'); if (c && S.deadline) c.textContent = Math.max(0, Math.ceil((S.deadline - S.now - (Date.now() - S.got)) / 1000)) + 's'; }
setInterval(tick, 500);

// ---------- taps ----------
document.addEventListener('click', async (e) => {
  const b = e.target.closest('[data-a]'); if (!b || b.disabled) return;
  const d = b.dataset, id = +d.id, h = d.h === '' || d.h == null ? null : +d.h;
  const open = (s) => { sheet = s; draw(); $('sheet').scrollTop = 0; };
  switch (d.a) {
    case 'color': form.color = +d.c; joinPage(); break;
    case 'join':
      b.focus();
      try { const r = await post('join', { ...form, token }); token = r.token; store.set('sky-token', token); store.set('sky-name', form.name); err = ''; start(); } catch (x) { err = x.message; joinPage(); }
      break;
    case 'tab': tab = d.k; document.activeElement?.blur(); draw(); scrollTo(0, 0); break;
    case 'close': sheet = null; draw(); break;
    case 'back': open({ k: 'tile', id: sheet.id }); break;
    case 'sq': {
      const all = G.placements.filter((c) => c.some((q) => q[0] === +d.x && q[1] === +d.y));
      const i = all.findIndex((c) => JSON.stringify(c) === JSON.stringify(place));
      place = all[(i + 1) % all.length]; draw(); break;
    }
    case 'placeIt': { const c = place; place = null; send({ t: 'place', cells: c }); break; }
    case 'tile': if (G.phase !== 'place') open({ k: 'tile', id }); break;
    case 'build': open({ k: 'build', id: sheet.id, y: +d.y, end: false }); break;
    case 'side': sheet.end = d.e === '1'; draw(); break;
    case 'doBuild': send({ t: 'build', tile: sheet.id, type: sheet.y, end: sheet.end }); break;
    case 'land': open({ k: 'land', id: sheet.id }); break;
    case 'doLand': send({ t: 'land', tile: sheet.id }); break;
    case 'opens': open({ k: 'opens' }); break;
    case 'open': open({ k: 'open', id, h, lic: true }); break;
    case 'lic': sheet.lic = b.checked; draw(); break;
    case 'doOpen': send({ t: 'open', tile: sheet.id, floor: sheet.h, license: sheet.lic }); break;
    case 'stock': open({ k: 'stock' }); break;
    case 'buyS': open({ k: 'buyS', s: +d.s, n: +d.n }); break;
    case 'doBuyS': send({ t: 'buyStock', sector: sheet.s, n: sheet.n }); break;
    case 'sellS': open({ k: 'sellS', s: +d.s, n: 1 }); break;
    case 'doSellS': send({ t: 'sellStock', sector: sheet.s, n: sheet.n }); break;
    case 'careers': open({ k: 'careers', extra: 0 }); break;
    case 'take': send({ t: 'career', career: +d.c }); break;
    case 'swap': send({ t: 'offer', kind: 'career', to: +d.to, price: sheet.extra }); break;
    case 'deal': open({ k: 'deal', kind: d.kind, id, h, price: null, to: null }); break;
    case 'to': sheet.to = +d.i; draw(); break;
    case 'doDeal': send({ t: 'offer', kind: sheet.kind, to: sheet.to, tile: sheet.id, floor: sheet.h, price: sheet.price }); break;
    case 'step': sheet[d.k] = Math.max(0, (sheet[d.k] || 0) + +d.d); draw(); break;
    case 'endAsk': if (G.actions) open({ k: 'end' }); else send({ t: 'end' }); break;
    case 'end': send({ t: 'end' }); break;
    case 'cancelOffer': send({ t: 'cancel' }); break;
    case 'yes': case 'no': send({ t: 'answer', yes: d.a === 'yes' }); break;
    case 'tax': send({ t: 'tax', halve: !!d.h }); break;
    case 'audit': send({ t: 'audit', call: !!d.c }); break;
    case 'bid': send({ t: 'bid', amount: d.n === '0' ? 0 : sheet.bid }); break;
    case 'debt': send({ t: 'debtSell', tile: id, floor: h }); break;
    case 'hardCash': send({ t: 'hardCash' }); break;
    case 'hardShares': send({ t: 'hardShares', sectors: d.s.split(',').map(Number) }); break;
    case 'hardSell': send({ t: 'hardSell', tile: id, floor: h }); break;
    case 'hardClose': send({ t: 'hardClose', tile: id, floor: h }); break;
  }
});
