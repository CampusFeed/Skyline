// Small QR code maker: byte mode, error level L, versions 1 to 6 (up to 134 characters).
const VERS = [null, [19, 7, 1], [34, 10, 1], [55, 15, 1], [80, 20, 1], [108, 26, 1], [136, 18, 2]];
const EXP = [], LOG = [];
for (let i = 0, x = 1; i < 255; i++) { EXP[i] = x; LOG[x] = i; x <<= 1; if (x & 256) x ^= 285; }
const mul = (a, b) => (a && b ? EXP[(LOG[a] + LOG[b]) % 255] : 0);

function ecc(data, n) {
  let gen = [1];
  for (let i = 0; i < n; i++) {
    const g = Array(gen.length + 1).fill(0);
    gen.forEach((c, j) => { g[j] ^= c; g[j + 1] ^= mul(c, EXP[i]); });
    gen = g;
  }
  const r = [...data, ...Array(n).fill(0)];
  for (let i = 0; i < data.length; i++) { const f = r[i]; if (f) gen.forEach((c, j) => { r[i + j] ^= mul(c, f); }); }
  return r.slice(data.length);
}

export function qrMatrix(text) {
  const bytes = [...Buffer.from(text, 'utf8')];
  const ver = VERS.findIndex((v, i) => i && bytes.length + 2 <= v[0]);
  if (ver < 0) throw new Error('Text is too long for the QR code');
  const [cap, ecN, blocks] = VERS[ver];
  const bits = [];
  const put = (v, n) => { for (let i = n - 1; i >= 0; i--) bits.push((v >> i) & 1); };
  put(4, 4); put(bytes.length, 8); bytes.forEach((b) => put(b, 8));
  put(0, Math.min(4, cap * 8 - bits.length));
  while (bits.length % 8) bits.push(0);
  const data = [];
  for (let i = 0; i < bits.length; i += 8) data.push(parseInt(bits.slice(i, i + 8).join(''), 2));
  for (let i = 0; data.length < cap; i++) data.push(i % 2 ? 17 : 236);
  const size = cap / blocks, parts = [];
  for (let b = 0; b < blocks; b++) parts.push(data.slice(b * size, (b + 1) * size));
  const ec = parts.map((d) => ecc(d, ecN)), all = [];
  for (let i = 0; i < size; i++) parts.forEach((d) => all.push(d[i]));
  for (let i = 0; i < ecN; i++) ec.forEach((d) => all.push(d[i]));

  const N = 17 + 4 * ver, m = Array.from({ length: N }, () => Array(N).fill(null));
  const set = (r, c, v) => { if (r >= 0 && c >= 0 && r < N && c < N) m[r][c] = v ? 1 : 0; };
  for (const [r0, c0] of [[0, 0], [0, N - 7], [N - 7, 0]]) {
    for (let r = -1; r < 8; r++) for (let c = -1; c < 8; c++) {
      const ring = Math.max(Math.abs(r - 3), Math.abs(c - 3));
      set(r0 + r, c0 + c, ring !== 2 && ring < 4);
    }
  }
  if (ver > 1) { const a = N - 7; for (let r = -2; r < 3; r++) for (let c = -2; c < 3; c++) set(a + r, a + c, Math.max(Math.abs(r), Math.abs(c)) !== 1); }
  for (let i = 8; i < N - 8; i++) { m[6][i] = m[i][6] = i % 2 ? 0 : 1; }
  // Format bits: level L, mask 0
  let f = 1 << 3, rem = f; for (let i = 0; i < 10; i++) rem = (rem << 1) ^ ((rem >> 9) * 0x537);
  f = ((f << 10) | rem) ^ 0x5412;
  const bit = (i) => (f >> i) & 1;
  for (let i = 0; i < 6; i++) set(i, 8, bit(i));
  set(7, 8, bit(6)); set(8, 8, bit(7)); set(8, 7, bit(8));
  for (let i = 9; i < 15; i++) set(8, 14 - i, bit(i));
  for (let i = 0; i < 8; i++) set(8, N - 1 - i, bit(i));
  for (let i = 8; i < 15; i++) set(N - 15 + i, 8, bit(i));
  set(N - 8, 8, 1);

  const stream = all.flatMap((b) => [7, 6, 5, 4, 3, 2, 1, 0].map((i) => (b >> i) & 1));
  let k = 0, up = true;
  for (let c = N - 1; c > 0; c -= 2) {
    if (c === 6) c--;
    for (let i = 0; i < N; i++) {
      const r = up ? N - 1 - i : i;
      for (const cc of [c, c - 1]) if (m[r][cc] === null) m[r][cc] = (stream[k++] || 0) ^ ((r + cc) % 2 === 0 ? 1 : 0);
    }
    up = !up;
  }
  return m;
}

export function qrSvg(text) {
  const m = qrMatrix(text), n = m.length + 8;
  let d = '';
  m.forEach((row, r) => row.forEach((v, c) => { if (v) d += `M${c + 4} ${r + 4}h1v1h-1z`; }));
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${n} ${n}" shape-rendering="crispEdges"><rect width="${n}" height="${n}" fill="#fff"/><path d="${d}" fill="#000"/></svg>`;
}
