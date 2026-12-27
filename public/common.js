export const $ = (id) => document.getElementById(id);
export const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const money = (n) => `$${n}K`;
export const store = {
  get(k) { try { return localStorage.getItem(k); } catch { return null; } },
  set(k, v) { try { localStorage.setItem(k, v); } catch { /* private mode */ } },
};
export async function post(name, body) {
  let r;
  try { r = await fetch('/api/' + name, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body || {}) }); }
  catch { throw new Error("Can't reach the game. Check your Wi-Fi."); }
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(d.error || 'That did not work.');
  return d;
}
export function connect(token, onState, onStatus) {
  let es, dead = false;
  const open = () => {
    es = new EventSource('/events' + (token ? '?token=' + encodeURIComponent(token) : ''));
    es.onmessage = (e) => { onStatus(true); onState(JSON.parse(e.data)); };
    es.onerror = () => { onStatus(false); es.close(); if (!dead) setTimeout(open, 1500); };
  };
  open();
  return () => { dead = true; es.close(); };
}
export function cardText(c, S) {
  if (!c) return ['', ''];
  if (c.k === 'boom') return [`Boom: ${S[c.sector]}`, 'Buildings, businesses and shares there pay a bonus.'];
  if (c.k === 'slump') return [`Slump: ${S[c.sector]}`, 'Businesses there pay nothing next time.'];
  if (c.k === 'tax') return ['Tax Day', 'Everyone pays half of their last paycheck.'];
  return ['Hard Times', 'The biggest paycheck must give something up.'];
}
