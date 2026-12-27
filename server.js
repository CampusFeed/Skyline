// Skyline server. Uses only what comes with Node.js.
import http from 'node:http';
import os from 'node:os';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { createGame, act, view, waiting, RuleError } from './src/rules.js';
import { botMove } from './src/bot.js';
import { qrSvg } from './src/qr.js';
import { CONFIG as C, SECTORS, TYPES, CAREERS } from './config.js';

const DIR = path.dirname(fileURLToPath(import.meta.url));
const PORT = +process.env.PORT || 3000;
const SAVE = process.env.SKYLINE_SAVE || path.join(DIR, 'data', 'save.json');
const BOT_NAMES = ['Ada', 'Basil', 'Cleo', 'Dex', 'Etta', 'Finn'];

// room: seats [{name, color, token, bot: null|'easy'|'normal', takenOver}], game: rules state or null
let room = load() || freshRoom();
room.askKey = null; // after a restart, questions get their full time again
const streams = new Set(); // {res, token|null}
let timer = null;

function freshRoom() {
  const letters = 'BCDFGHJKLMNPQRSTVWXZ';
  return { code: Array.from({ length: 4 }, () => letters[crypto.randomInt(letters.length)]).join(''), seats: [], game: null, version: 1, showWorth: true };
}
function load() {
  try { const r = JSON.parse(fs.readFileSync(SAVE, 'utf8')); return r && Array.isArray(r.seats) ? r : null; } catch { return null; }
}
function save() {
  fs.mkdirSync(path.dirname(SAVE), { recursive: true });
  fs.writeFileSync(SAVE + '.tmp', JSON.stringify(room));
  fs.renameSync(SAVE + '.tmp', SAVE);
}

function addresses() {
  const list = [];
  for (const [name, nets] of Object.entries(os.networkInterfaces())) for (const a of nets || []) {
    if (a.family !== 'IPv4' || a.internal) continue;
    const virtual = /virtual|vmware|vbox|docker|wsl|vethernet|hyper|tailscale|utun|bridge/i.test(name);
    const rank = (virtual ? 10 : 0) + (a.address.startsWith('192.168.') ? 0 : a.address.startsWith('10.') ? 1 : a.address.startsWith('172.') ? 2 : 3);
    list.push({ ip: a.address, rank });
  }
  return list.sort((a, b) => a.rank - b.rank).map((x) => x.ip);
}
const joinUrl = (ip) => `http://${ip}:${PORT}/play?room=${room.code}`;

// ---------- sending screens ----------
const seatOf = (token) => (token ? room.seats.findIndex((s) => s.token === token) : -1);
const online = (i) => [...streams].some((c) => c.token && c.token === room.seats[i].token);

function screen(token) {
  const i = seatOf(token);
  const out = {
    version: room.version, code: room.code, started: !!room.game, you: i,
    seats: room.seats.map((s, k) => ({ name: s.name, color: s.color, bot: s.bot, takenOver: !!s.takenOver, online: s.bot ? true : online(k) })),
    showWorth: room.showWorth, deadline: room.deadline || null, now: Date.now(),
  };
  if (room.game) {
    out.game = view(room.game, i >= 0 ? i : null);
    if (out.game.me && !room.showWorth && room.game.phase !== 'over') delete out.game.me.worth;
  }
  return out;
}
function push() {
  for (const c of streams) c.res.write(`data: ${JSON.stringify(screen(c.token))}\n\n`);
}
function changed() { room.version++; schedule(); save(); push(); }

// ---------- computer players and time limits ----------
function schedule() {
  clearTimeout(timer); timer = null;
  const g = room.game;
  room.deadline = null;
  if (!g || g.phase === 'over') { room.askKey = null; return; }
  const wait = waiting(g);
  const bot = wait.find((p) => room.seats[p].bot);
  const limit = g.phase === 'turn' && g.offer ? C.timers.offer : g.phase === 'hardOffer' ? C.timers.offer
    : g.phase === 'audit' ? C.timers.audit : g.phase === 'bid' ? C.timers.bid : g.phase === 'tax' ? C.timers.tax : 0;
  const askKey = limit ? `${g.phase}:${g.round}:${g.turn}:${g.offers}:${g.phase === 'hardOffer' ? g.ask.buyers.length + ':' + g.ask.refused.length : ''}${g.phase === 'bid' ? g.ask.p + ':' + g.ask.tile + ':' + g.ask.floor + g.ask.stage : ''}` : null;
  if (limit) {
    if (room.askKey !== askKey) room.askEnds = Date.now() + limit * 1000 * (+process.env.SKYLINE_TIMER || 1);
    room.deadline = room.askEnds;
  }
  room.askKey = askKey;
  if (bot != null) timer = setTimeout(() => botTurn(bot), C.botDelay * (process.env.SKYLINE_FAST ? 0.01 : 1));
  else if (limit) timer = setTimeout(timeUp, Math.max(0, room.askEnds - Date.now()));
}
function botTurn(p) {
  const g = room.game;
  if (!g || !waiting(g).includes(p)) return schedule();
  let move = null;
  try { move = botMove(view(g, p), room.seats[p].bot || 'normal'); room.game = act(g, p, move); }
  catch (e) {
    if (!(e instanceof RuleError)) console.error('Computer player problem:', e);
    if (!fallback(p)) return;
  }
  changed();
}
function defaultMove(p) {
  const g = room.game;
  if (g.phase === 'turn') return g.offer ? { t: 'answer', yes: false } : { t: 'end' };
  if (g.phase === 'hardOffer' || (g.phase === 'bid' && g.ask.stage === 'realtor')) return { t: 'answer', yes: false };
  if (g.phase === 'bid') return { t: 'bid', amount: 0 };
  if (g.phase === 'tax') return { t: 'tax', halve: false };
  if (g.phase === 'audit') return { t: 'audit', call: false };
  return botMove(view(g, p));
}
function fallback(p) {
  try { room.game = act(room.game, p, defaultMove(p)); return true; } catch (e) { console.error('Could not move on:', e); return false; }
}
function timeUp() {
  // Answer only for the question that ran out of time, never for whatever comes next.
  const { phase, round, turn } = room.game;
  for (const p of waiting(room.game)) {
    const g = room.game;
    if (g.phase !== phase || g.round !== round || g.turn !== turn || !waiting(g).includes(p)) break;
    fallback(p);
  }
  changed();
}

// ---------- requests ----------
const isHost = (req) => ['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(req.socket.remoteAddress);
class Problem extends Error {}

const api = {
  join(b) {
    if (String(b.code || '').toUpperCase() !== room.code) throw new Problem('That room code is not right.');
    const back = seatOf(b.token);
    if (back >= 0) return { token: b.token };
    if (room.game) throw new Problem('This game has already started.');
    const name = String(b.name || '').trim().slice(0, 14);
    if (!name) throw new Problem('Enter your name.');
    if (room.seats.some((s) => s.name.toLowerCase() === name.toLowerCase())) throw new Problem('Someone already has that name.');
    if (room.seats.length >= 6) throw new Problem('The game is full.');
    const token = crypto.randomBytes(16).toString('hex');
    room.seats.push({ name, color: freeColor(b.color), token, bot: null });
    changed();
    return { token };
  },
  act(b) {
    const i = seatOf(b.token);
    if (i < 0) throw new Problem('Join the game first.');
    if (!room.game) throw new Problem('The game has not started.');
    if (room.seats[i].bot) throw new Problem('The computer is playing for you. Ask the host to give your seat back.');
    if (b.action?.t !== 'refuse' && b.version !== room.version) throw new Problem('The game just changed. Check the screen and try again.');
    room.game = act(room.game, i, b.action);
    changed();
    return { ok: true };
  },
};
const hostApi = {
  addBot(b) {
    if (room.game) throw new Problem('The game has already started.');
    if (room.seats.length >= 6) throw new Problem('The game is full.');
    const name = BOT_NAMES.find((n) => !room.seats.some((s) => s.name === n));
    room.seats.push({ name, color: freeColor(), token: null, bot: b.level === 'easy' ? 'easy' : 'normal' });
  },
  remove(b) {
    if (room.game) throw new Problem('The game has already started.');
    if (room.seats[b.seat]) room.seats.splice(b.seat, 1);
  },
  start() {
    if (room.game) throw new Problem('The game has already started.');
    if (room.seats.length < 3) throw new Problem('You need at least 3 players. Add computer players to fill seats.');
    room.game = createGame(room.seats.map((s) => s.name), crypto.randomInt(2 ** 31));
  },
  takeOver(b) {
    const s = room.seats[b.seat];
    if (!s || !s.token) throw new Problem('That is already a computer player.');
    s.bot = b.on ? 'normal' : null; s.takenOver = !!b.on;
  },
  worth(b) { room.showWorth = !!b.on; },
  newGame(b) {
    const seats = b.keep ? room.seats.map((s) => ({ ...s, bot: s.takenOver ? null : s.bot, takenOver: false })) : [];
    room = { ...freshRoom(), seats, showWorth: room.showWorth, version: room.version, ...(b.keep ? { code: room.code } : {}) };
  },
};
function freeColor(want) {
  const used = room.seats.map((s) => s.color);
  if (Number.isInteger(want) && want >= 0 && want < 6 && !used.includes(want)) return want;
  return [0, 1, 2, 3, 4, 5].find((c) => !used.includes(c));
}

const MIME = { '.html': 'text/html', '.css': 'text/css', '.js': 'text/javascript', '.svg': 'image/svg+xml' };
const PAGES = { '/': 'board.html', '/board': 'board.html', '/play': 'play.html' };

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x');
  const send = (code, body, type = 'application/json') => { res.writeHead(code, { 'Content-Type': type + '; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' }); res.end(body); };
  try {
    if (req.method === 'GET') {
      if (url.pathname === '/events') {
        res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store', Connection: 'keep-alive' });
        const token = url.searchParams.get('token');
        const client = { res, token: seatOf(token) >= 0 ? token : null };
        streams.add(client);
        req.on('close', () => { streams.delete(client); push(); });
        return push();
      }
      if (url.pathname === '/info') {
        const ips = addresses();
        return send(200, JSON.stringify({ host: isHost(req), urls: ips.map(joinUrl), config: C, SECTORS, TYPES, CAREERS }));
      }
      if (url.pathname === '/qr.svg') {
        const ips = addresses(), k = Math.min(ips.length - 1, Math.max(0, +url.searchParams.get('i') || 0));
        return send(200, qrSvg(ips.length ? joinUrl(ips[k]) : joinUrl('localhost')), 'image/svg+xml');
      }
      const file = PAGES[url.pathname] || url.pathname.slice(1);
      if (!/^[\w-]+\.(html|css|js|svg)$/.test(file) || !fs.existsSync(path.join(DIR, 'public', file))) return send(404, 'Not found', 'text/plain');
      return send(200, fs.readFileSync(path.join(DIR, 'public', file)), MIME[path.extname(file)]);
    }
    if (req.method !== 'POST' || !url.pathname.startsWith('/api/')) return send(404, 'Not found', 'text/plain');
    if (!/^application\/json/.test(req.headers['content-type'] || '')) throw new Problem('Bad request.');
    let raw = '';
    for await (const chunk of req) { raw += chunk; if (raw.length > 20000) throw new Problem('Too much data.'); }
    let body; try { body = JSON.parse(raw || '{}'); } catch { throw new Problem('Bad request.'); }
    const name = url.pathname.slice(5);
    if (Object.hasOwn(api, name)) return send(200, JSON.stringify(api[name](body) || {}));
    if (Object.hasOwn(hostApi, name)) {
      if (!isHost(req)) return send(403, JSON.stringify({ error: 'Only the computer running the game can do that.' }));
      hostApi[name](body); changed();
      return send(200, '{}');
    }
    send(404, '{"error":"Not found"}');
  } catch (e) {
    if (e instanceof RuleError || e instanceof Problem) return send(400, JSON.stringify({ error: e.message }));
    console.error(e);
    send(500, JSON.stringify({ error: 'Something went wrong. Check the computer running the game.' }));
  }
});
setInterval(() => { for (const c of streams) c.res.write(': hi\n\n'); }, 20000).unref();

server.on('error', (e) => {
  if (e.code === 'EADDRINUSE') console.error(`\nPort ${PORT} is already in use. Is Skyline already running? You can also try: PORT=3001 npm start\n`);
  else console.error(e);
  process.exit(1);
});
server.listen(PORT, '0.0.0.0', () => {
  const ips = addresses();
  console.log('\nSkyline is running.\n');
  console.log(`  Board (open on this computer):  http://localhost:${PORT}`);
  console.log(`  Phones (same Wi-Fi):            ${ips.length ? joinUrl(ips[0]) : 'no network found, connect to Wi-Fi and restart'}`);
  console.log(`  Room code:                      ${room.code}\n`);
  console.log('  Press Ctrl+C to stop. Your game is saved and picks up where it left off.\n');
  schedule();
});
