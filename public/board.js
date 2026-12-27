import { $, esc, money, post, connect, cardText, store } from '/common.js';

const info = await (await fetch('/info')).json();
const { SECTORS, TYPES, CAREERS, config: C } = info;
let S = null, ipIdx = 0, seenLog = null, seenFloors = null, bannerTimer = 0, queue = [], endDrawn = null;
let still = store.get('sky-still') === '1', mute = store.get('sky-mute') === '1', err = '';
document.body.classList.toggle('still', still);

const PC = [['#ee9d80', '#d9542b', '#a53a18', '#3d1206'], ['#9ccb8b', '#3f8630', '#2c6321', '#0f2a09'], ['#f0c465', '#c98a0c', '#946405', '#352301'],
  ['#e89bbf', '#c13b7b', '#8f2757', '#38091f'], ['#b0a5e6', '#6552c4', '#473796', '#170e42'], ['#8fc0e4', '#1f74b5', '#135384', '#04243c']];
const GROUND = ['#e3d7b4', '#bfdcd6', '#efc9b6', '#cfd9a8', '#dcc8e4'];
const LOT = ['#f6efd8', '#e2f1ee', '#fbe7dd', '#e9efd3', '#f0e6f4'];
const col = (p) => PC[S.seats[p].color];

connect(null, (s) => { S = s; render(); }, (ok) => { $('offline').hidden = ok; });

async function host(name, body) {
  err = '';
  try { await post(name, body); } catch (e) { err = e.message; render(); }
}
document.addEventListener('click', (e) => {
  const b = e.target.closest('[data-do]'); if (!b) return;
  const d = b.dataset;
  if (d.do === 'bot') host('addBot', { level: d.level });
  if (d.do === 'remove') host('remove', { seat: +d.seat });
  if (d.do === 'start') host('start');
  if (d.do === 'worth') host('worth', { on: !S.showWorth });
  if (d.do === 'take') host('takeOver', { seat: +d.seat, on: d.on === '1' });
  if (d.do === 'new') { if (confirm('End this game and start a new one?')) host('newGame', { keep: d.keep === '1' }); }
  if (d.do === 'ip') { ipIdx = (ipIdx + 1) % info.urls.length; render(); }
  if (d.do === 'still') { still = !still; store.set('sky-still', still ? '1' : '0'); document.body.classList.toggle('still', still); render(); }
  if (d.do === 'mute') { mute = !mute; store.set('sky-mute', mute ? '1' : '0'); render(); }
});

// ---------- sound ----------
let audio;
function tone(freqs, len = 0.12) {
  if (mute) return;
  try {
    audio ||= new AudioContext();
    if (audio.state !== 'running') return;
    freqs.forEach((f, i) => {
      const o = audio.createOscillator(), g = audio.createGain(), t = audio.currentTime + i * len;
      o.frequency.value = f; o.type = 'triangle'; g.gain.setValueAtTime(0.12, t); g.gain.exponentialRampToValueAtTime(0.001, t + len * 1.6);
      o.connect(g).connect(audio.destination); o.start(t); o.stop(t + len * 1.7);
    });
  } catch { /* no sound available */ }
}
document.addEventListener('pointerdown', () => { try { audio ||= new AudioContext(); audio.resume(); } catch { /* ignore */ } });
const SOUND = { build: [196], finish: [392, 494, 587], biz: [523, 659], boom: [440, 554, 659, 880], bad: [233, 185], round: [330], stock: [587], deal: [494, 440], career: [440, 330] };

// ---------- main ----------
function render() {
  const started = S.started;
  $('lobby').hidden = started; $('game').hidden = !started;
  if (!started) { seenLog = seenFloors = null; endDrawn = null; $('end').hidden = true; return lobby(); }
  const g = S.game;
  top(g); market(g); players(g); sectors(g); city(g); log(g);
  if (g.over) end(g); else { $('end').hidden = true; endDrawn = null; }
}

function lobby() {
  const url = info.urls[ipIdx];
  $('lobby').innerHTML = `<div>
    <h1>Skyline</h1>
    <p class="lead">Scan the code with your phone to take a seat. Phones need to be on the same Wi\u2011Fi as this computer.</p>
    <div class="join">${url ? `<img src="/qr.svg?i=${ipIdx}&c=${S.code}" alt="QR code to join">` : ''}
      <div><p class="soft">Room code</p><p class="code">${esc(S.code)}</p>
      <p class="url">${url ? esc(url.replace(/\?.*/, '')) : 'No network found. Connect this computer to Wi-Fi, then restart.'}</p>
      ${info.urls.length > 1 ? '<button data-do="ip" style="margin-top:12px">Phones can\'t connect? Try another address</button>' : ''}</div></div></div>
  <div><h2>${S.seats.length} of 6 players</h2>
    <ul class="seats">${Array.from({ length: 6 }, (_, i) => {
    const s = S.seats[i];
    return s ? `<li><span class="chip" style="background:var(--p${s.color});width:22px;height:22px"></span><b>${esc(s.name)}</b><span class="soft">${s.bot ? `Computer, ${s.bot}` : s.online ? 'Ready' : 'Phone disconnected'}</span>${info.host ? `<button data-do="remove" data-seat="${i}" aria-label="Remove ${esc(s.name)}">Remove</button>` : ''}</li>` : `<li class="empty">${i < 3 ? 'Needed to start' : 'Open seat'}</li>`;
  }).join('')}</ul>
    ${info.host ? `<div class="row"><button data-do="bot" data-level="normal" ${S.seats.length > 5 ? 'disabled' : ''}>Add computer player</button><button data-do="bot" data-level="easy" ${S.seats.length > 5 ? 'disabled' : ''}>Add easy computer player</button></div>
    <div class="row" style="margin-top:12px"><button class="go" data-do="start" ${S.seats.length < 3 ? 'disabled' : ''}>Start game</button><button data-do="worth">Phones show net worth: ${S.showWorth ? 'on' : 'off'}</button></div>` : '<p class="soft">Open this page on the computer running the game to start.</p>'}
    <p class="err" role="alert">${esc(err)}</p></div>`;
}

function top(g) {
  const w = g.waiting, name = (p) => esc(S.seats[p].name);
  let t = '';
  if (g.phase === 'place') t = `${name(g.cur)} is placing land`;
  else if (g.phase === 'turn') t = g.offer ? `${name(g.offer.to)} has an offer from ${name(g.offer.from)}` : `${name(g.cur)}'s turn`;
  else if (g.phase === 'audit') t = 'Will anyone call the audit?';
  else if (g.phase === 'tax') t = 'Tax Day';
  else if (g.phase === 'bid') t = 'A floor is up for sale';
  else if (w.length) t = `${name(w[0])} has to decide`;
  $('top').innerHTML = `<span class="turn">${t}</span><span class="meta">${g.phase === 'turn' && !g.offer ? `${g.actions} action${g.actions === 1 ? '' : 's'} left` : ''}</span>
    <span class="meta">Round ${g.round} of ${g.maxRounds}</span><span class="meta">Goal ${money(g.goal)}</span>
    <span class="tools"><button data-do="mute">Sound ${mute ? 'off' : 'on'}</button><button data-do="still">Motion ${still ? 'off' : 'on'}</button>${info.host ? '<button data-do="new" data-keep="1">New game</button>' : ''}</span>`;
}
function market(g) {
  $('market').innerHTML = g.market.map((c, i) => { const [a, b] = cardText(c, SECTORS); return `<div class="mk ${c.k}"><small>${i ? 'After that' : 'End of this round'}</small><b>${a}</b><p>${b}</p></div>`; }).join('');
}
function players(g) {
  $('players').innerHTML = S.seats.map((s, i) => `<div class="pl ${g.waiting.includes(i) ? 'now' : ''}"><span class="bar" style="background:var(--p${s.color})"></span>
    <div><b>${esc(s.name)}</b>${i === g.first ? ' <span title="First player">①</span>' : ''}${s.bot && !s.takenOver ? '' : !s.online && !s.bot ? ' <span class="soft">offline</span>' : ''}${info.host && !(s.bot && !s.takenOver) && (!s.online || s.takenOver) ? `<button data-do="take" data-seat="${i}" data-on="${s.takenOver ? 0 : 1}">${s.takenOver ? 'Give back' : 'Let computer play'}</button>` : ''}</div>
    <div class="pc num">Paycheck ${money(g.lastPay[i])}</div>
    <div class="c">${CAREERS[g.career[i]]}${s.bot ? ', computer' : ''}</div><div class="left num" title="Unused pieces: apartments, shops, offices, hotel">${g.pieces[i].map((n, y) => 'ASOH'[y] + n).join(' ')}</div></div>`).join('');
}
function sectors(g) {
  $('sectors').innerHTML = g.sectors.map((s) => {
    const toll = g.tolls.find((t) => t.sector === s)?.owner;
    return `<div class="sc" style="background:var(--s${s})"><b>${SECTORS[s]}</b><span class="v num">${money(g.values[s])}</span><small>${g.supply[s]} shares left${g.slump === s ? ', in a slump' : ''}${toll != null ? `, ${esc(S.seats[toll].name)} charges tolls` : ''}</small></div>`;
  }).join('');
}
function log(g) {
  $('log').innerHTML = [...g.log].reverse().slice(0, 24).map((l) => `<p>${esc(l.text)}</p>`).join('');
  const last = g.log.at(-1)?.id || 0;
  if (seenLog != null) {
    const fresh = g.log.filter((l) => l.id > seenLog);
    const loud = fresh.filter((l) => ['boom', 'bad', 'finish', 'round', 'career'].includes(l.kind) && !/paid|returned/.test(l.text));
    queue.push(...loud); if (queue.length > 4) queue = queue.slice(-4);
    const f = fresh.find((l) => SOUND[l.kind]); if (f) tone(SOUND[f.kind]);
    nextBanner();
  }
  seenLog = last;
}
function nextBanner() {
  if (bannerTimer || !queue.length) return;
  const l = queue.shift();
  $('banner').innerHTML = `<div class="${l.kind === 'bad' ? 'bad' : l.kind === 'boom' || l.kind === 'finish' ? 'good' : ''}">${esc(l.text)}</div>`;
  bannerTimer = setTimeout(() => { bannerTimer = 0; $('banner').innerHTML = ''; nextBanner(); }, queue.length ? 2200 : 4000);
}

// ---------- the city, drawn at an angle ----------
const A = 46, B = 23, H = 27, OX = 430, OY = 128;
const at = (x, y, z = 0) => [OX + (x - y) * A, OY + (x + y) * B - z * H];
const pts = (a) => a.map((p) => p.map((n) => Math.round(n * 10) / 10).join()).join(' ');
const poly = (a, f, extra = '') => `<polygon points="${pts(a)}" fill="${f}" ${extra}/>`;

function facade(type, side, c) {
  // Drawn on one square's wall: 46 wide, 27 tall
  const dark = c[3], lite = '#fff';
  if (type === 0) return [6, 26].map((x) => `<rect x="${x}" y="8" width="13" height="11" fill="${lite}" opacity="${side ? 0.55 : 0.8}"/><path d="M${x + 6.5} 8v11" stroke="${dark}" stroke-width="1"/>`).join('');
  if (type === 1) return `<rect x="3" y="14" width="40" height="10" fill="${lite}" opacity="${side ? 0.5 : 0.75}"/>` + [0, 1, 2, 3, 4].map((i) => `<rect x="${1 + i * 9}" y="6" width="9" height="7" fill="${i % 2 ? lite : dark}"/>`).join('');
  if (type === 2) return `<rect x="0" y="5" width="46" height="17" fill="${lite}" opacity="${side ? 0.45 : 0.65}"/>` + [6, 14, 22, 30, 38].map((x) => `<path d="M${x} 5v17" stroke="${dark}" stroke-width="1.6"/>`).join('');
  return [10, 23, 36].map((x) => `<circle cx="${x}" cy="13.5" r="4.6" fill="#ffe28a" stroke="${dark}" stroke-width="1.2"/>`).join('') + `<path d="M0 24.5h46" stroke="#ffe28a" stroke-width="2"/>`;
}

function city(g) {
  let h = '';
  h += poly([at(0, 0), at(8, 0), at(8, 8), at(0, 8)].map(([x, y]) => [x, y + 14]), '#8fa39b');
  h += poly([at(0, 8), at(8, 8), at(8, 0)].flatMap((p, i, a) => [p]).concat([[at(8, 0)[0], at(8, 0)[1] + 14], [at(8, 8)[0], at(8, 8)[1] + 14], [at(0, 8)[0], at(0, 8)[1] + 14]]), '#7b9088');
  const sec = (x, y) => (x > 1 && x < 6 && y > 1 && y < 6 ? 0 : 1 + (x > 3) + 2 * (y > 3));
  for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) {
    const s = sec(x, y), open = g.sectors.includes(s);
    h += poly([at(x, y), at(x + 1, y), at(x + 1, y + 1), at(x, y + 1)], open ? GROUND[s] : '#b9c4be', 'stroke="#fff" stroke-opacity=".55" stroke-width="1"');
  }
  for (const t of g.tiles) {
    const [a, b] = [t.cells[0], t.cells.at(-1)], i = 0.07;
    const q = [at(a[0] + i, a[1] + i), at(b[0] + 1 - i, a[1] + i), at(b[0] + 1 - i, b[1] + 1 - i), at(a[0] + i, b[1] + 1 - i)];
    h += poly(q, LOT[t.sector], `stroke="${t.owner == null ? '#54706b' : col(t.owner)[1]}" stroke-width="${t.owner == null ? 1.6 : 4}" ${t.owner == null ? 'stroke-dasharray="6 5"' : ''}`);
  }
  // names lying on the ground beside the board
  const lay = (txt, x, y, m) => `<text transform="matrix(${m.join()},${at(x, y).join()})" font-size="26" font-weight="800" fill="#54706b" text-anchor="middle">${txt}</text>`;
  const alongX = [0.894, 0.447, -0.894, 0.447], alongY = [0.894, -0.447, 0.894, 0.447];
  h += lay('Industrial', 2, 8.75, alongX) + lay('Entertainment', 6, 8.75, alongX) + lay('Harbor', 8.75, 2, alongY) + lay('Tech', -0.45, 2, alongY);

  const now = new Set(), cells = {};
  for (const t of g.tiles) t.floors.forEach((f, z) => {
    const id = `${t.id}:${z}`, bid = f.biz ? `${id}:b${f.biz.owner}` : null;
    now.add(id); if (bid) now.add(bid);
    f.cells.forEach((c, k) => { (cells[c] ||= []).push({ t, f, z, c, k, id, bid }); });
  });
  const fresh = (id) => seenFloors && !seenFloors.has(id);
  for (let d = 0; d < 15; d++) for (let x = Math.max(0, d - 7); x <= Math.min(7, d); x++) {
    const y = d - x;
    for (const o of cells[[x, y]] || []) {
      const { t, f, z } = o, c = col(f.owner), has = (cx, cy) => f.cells.some((q) => q[0] === cx && q[1] === cy);
      let s = '';
      const L = at(x, y + 1, z + 1), F = at(x + 1, y + 1, z + 1), R = at(x + 1, y, z + 1), T = at(x, y, z + 1);
      if (!has(x, y + 1)) s += poly([L, F, [F[0], F[1] + H], [L[0], L[1] + H]], c[1], `stroke="${c[1]}" stroke-width=".6"`) + `<g transform="matrix(1,.5,0,1,${L})">${facade(f.type, 0, c)}</g>`;
      if (!has(x + 1, y)) s += poly([F, R, [R[0], R[1] + H], [F[0], F[1] + H]], c[2], `stroke="${c[2]}" stroke-width=".6"`) + `<g transform="matrix(1,-.5,0,1,${F})">${facade(f.type, 1, c)}</g>`;
      s += poly([T, R, F, L], c[0], `stroke="${c[0]}" stroke-width=".6"`);
      if (z === t.floors.length - 1 && o.k === f.cells.length - 1) s += `<text x="${T[0]}" y="${T[1] + B + 6}" text-anchor="middle" font-size="17" font-weight="800" fill="${c[3]}">${'ASOH'[f.type]}</text>`;
      h += `<g class="${fresh(o.id) ? 'drop' : ''}">${s}</g>`;
      if (f.biz && o.k === f.cells.length - 1) {
        const m = [(L[0] + F[0]) / 2, (L[1] + F[1]) / 2 + H / 2], bc = col(f.biz.owner);
        h += `<g class="${fresh(o.bid) ? 'grow' : ''}"><circle cx="${m[0]}" cy="${m[1]}" r="11" fill="${bc[1]}" stroke="#fff" stroke-width="2.5"/><text x="${m[0]}" y="${m[1] + 4.5}" text-anchor="middle" font-size="13" font-weight="800" fill="#fff">${esc([...S.seats[f.biz.owner].name][0].toUpperCase())}</text></g>`;
      }
    }
  }
  seenFloors = now;
  if (city.last !== h) { $('city').innerHTML = h; city.last = h; }
}

function end(g) {
  $('end').hidden = false;
  if (endDrawn === S.code + g.log.at(-1).id) return;
  endDrawn = S.code + g.log.at(-1).id;
  const o = g.over, n = (p) => esc(S.seats[p].name);
  const hist = g.history, max = Math.max(...hist.flat(), g.goal), W = 1000, HH = 300;
  const px = (i) => 40 + (i / Math.max(1, hist.length - 1)) * (W - 160), py = (v) => HH - 20 - (v / max) * (HH - 40);
  const ends = S.seats.map((_, p) => ({ p, y: py(hist.at(-1)[p]) })).sort((a, b) => a.y - b.y);
  ends.forEach((e, i) => { if (i) e.y = Math.max(e.y, ends[i - 1].y + 19); });
  $('end').innerHTML = `<h1>${n(o.winner)} wins</h1>
    <p style="font-size:20px">${o.caller == null ? 'The game reached the last round.' : o.caller === o.winner ? `${n(o.caller)} called the audit and was the richest.` : `${n(o.caller)} called the audit, but ${n(o.winner)} was richer.`}</p>
    <table class="num"><tr><th>Player</th><th>Cash</th><th>Shares</th><th>Floors</th><th>Businesses</th><th>Land</th><th>Buildings</th><th>Net worth</th></tr>
    ${o.final.map((f) => `<tr><td><span class="chip" style="background:var(--p${S.seats[f.p].color})"></span> <b>${n(f.p)}</b> <span class="soft">${CAREERS[g.career[f.p]]}</span></td><td>${f.cash}</td><td>${f.shares}</td><td>${f.floors}</td><td>${f.businesses}</td><td>${f.land}</td><td>${f.buildings}</td><td><b>${money(f.total)}</b></td></tr>`).join('')}</table>
    <h2>Net worth by round</h2>
    <svg viewBox="0 0 ${W} ${HH}" role="img" aria-label="Net worth of each player by round"><path d="M40 ${py(g.goal)}H${W - 120}" stroke="#54706b" stroke-dasharray="5 6"/><text x="44" y="${py(g.goal) - 6}" font-size="14" fill="#54706b">Goal ${money(g.goal)}</text>
    ${S.seats.map((s, p) => `<polyline fill="none" stroke="${PC[s.color][1]}" stroke-width="3.5" stroke-linejoin="round" points="${hist.map((r, i) => px(i) + ',' + py(r[p])).join(' ')}"/>`).join('')}
    ${ends.map((e) => `<text x="${W - 112}" y="${e.y + 5}" font-size="16" font-weight="700" fill="${PC[S.seats[e.p].color][2]}">${n(e.p)}</text>`).join('')}</svg>
    ${info.host ? '<div class="row" style="margin-top:20px"><button class="go" data-do="new" data-keep="1">Play again with the same players</button><button data-do="new" data-keep="0">New players</button></div>' : ''}`;
}
