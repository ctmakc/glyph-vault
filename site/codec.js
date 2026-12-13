// Глиф-сейф: файл + пароль → AES-256-GCM → Reed-Solomon → сетка треугольников (RGBA) и обратно.
// Один модуль для браузера и Node (WebCrypto в обоих). Без зависимостей.

export const FORMAT = {
  magic: [0x47, 0x4c, 0x46], // "GLF"
  version: 1,
  headerLen: 40,             // magic3 + ver1 + iter4 + salt16 + iv12 + ctLen4
  nsym: 32,                  // байт коррекции на блок RS(≤255): исправляет до 16 байт в блоке
  quiet: 2,                  // поля вокруг рамки, клеток
  bitsPerCell: 4,            // 4 цвета × 4 ориентации треугольника = 16 состояний
  pbkdf2Iterations: 600000,  // OWASP 2023 для PBKDF2-SHA256
};

// Цвета: бумага и четыре краски. Подобраны так, чтобы краски далеко отстояли друг от друга и от бумаги.
export const PALETTE = {
  paper: [242, 244, 245],
  inks: [
    [24, 26, 33],    // графит
    [214, 52, 34],   // киноварь
    [28, 92, 214],   // кобальт
    [16, 150, 96],   // малахит
  ],
};

/* ───────────── Галуа GF(256) и Reed-Solomon ───────────── */
const EXP = new Uint8Array(512);
const LOG = new Uint8Array(256);
(() => {
  let x = 1;
  for (let i = 0; i < 255; i++) {
    EXP[i] = x; LOG[x] = i;
    x <<= 1; if (x & 0x100) x ^= 0x11d;
  }
  for (let i = 255; i < 512; i++) EXP[i] = EXP[i - 255];
})();
const gmul = (a, b) => (a === 0 || b === 0) ? 0 : EXP[LOG[a] + LOG[b]];
const gdiv = (a, b) => { if (b === 0) throw new Error('div0'); return a === 0 ? 0 : EXP[(LOG[a] + 255 - LOG[b]) % 255]; };
const gpow = (x, p) => EXP[(((LOG[x] * p) % 255) + 255) % 255];
const ginv = (x) => EXP[255 - LOG[x]];
const pscale = (p, x) => p.map((c) => gmul(c, x));
const padd = (p, q) => {
  const n = Math.max(p.length, q.length); const r = new Array(n).fill(0);
  for (let i = 0; i < p.length; i++) r[i + n - p.length] = p[i];
  for (let i = 0; i < q.length; i++) r[i + n - q.length] ^= q[i];
  return r;
};
const pmul = (p, q) => {
  const r = new Array(p.length + q.length - 1).fill(0);
  for (let j = 0; j < q.length; j++) for (let i = 0; i < p.length; i++) r[i + j] ^= gmul(p[i], q[j]);
  return r;
};
const peval = (p, x) => { let y = p[0]; for (let i = 1; i < p.length; i++) y = gmul(y, x) ^ p[i]; return y; };
const pdiv = (dividend, divisor) => {
  const out = Array.from(dividend);
  for (let i = 0; i < dividend.length - (divisor.length - 1); i++) {
    const c = out[i];
    if (c !== 0) for (let j = 1; j < divisor.length; j++) if (divisor[j] !== 0) out[i + j] ^= gmul(divisor[j], c);
  }
  const sep = out.length - (divisor.length - 1);
  return [out.slice(0, sep), out.slice(sep)];
};

const GEN = new Map();
function generator(nsym) {
  if (!GEN.has(nsym)) {
    let g = [1];
    for (let i = 0; i < nsym; i++) g = pmul(g, [1, gpow(2, i)]);
    GEN.set(nsym, g);
  }
  return GEN.get(nsym);
}

export function rsEncode(msg, nsym) {
  const gen = generator(nsym);
  const out = new Uint8Array(msg.length + nsym);
  out.set(msg);
  for (let i = 0; i < msg.length; i++) {
    const c = out[i];
    if (c !== 0) for (let j = 1; j < gen.length; j++) out[i + j] ^= gmul(gen[j], c);
  }
  out.set(msg);
  return out;
}

function syndromes(msg, nsym) {
  const s = new Array(nsym + 1).fill(0);
  for (let i = 0; i < nsym; i++) s[i + 1] = peval(msg, gpow(2, i));
  return s;
}

// Возвращает исправленный блок и число исправленных байт; бросает, если ошибок больше nsym/2.
export function rsDecode(block, nsym) {
  const msg = Array.from(block);
  const synd = syndromes(msg, nsym);
  if (synd.every((v) => v === 0)) return { data: Uint8Array.from(msg.slice(0, msg.length - nsym)), fixed: 0 };
  // Берлекэмп — Мэсси
  let errLoc = [1]; let oldLoc = [1];
  const shift = synd.length - nsym;
  for (let i = 0; i < nsym; i++) {
    const K = i + shift;
    let delta = synd[K];
    for (let j = 1; j < errLoc.length; j++) delta ^= gmul(errLoc[errLoc.length - 1 - j], synd[K - j]);
    oldLoc = oldLoc.concat([0]);
    if (delta !== 0) {
      if (oldLoc.length > errLoc.length) {
        const nl = pscale(oldLoc, delta);
        oldLoc = pscale(errLoc, ginv(delta));
        errLoc = nl;
      }
      errLoc = padd(errLoc, pscale(oldLoc, delta));
    }
  }
  while (errLoc.length && errLoc[0] === 0) errLoc.shift();
  const errs = errLoc.length - 1;
  if (errs * 2 > nsym) throw new Error('rs: too many errors');
  // Ченя
  const rev = errLoc.slice().reverse();
  const n = msg.length; const pos = [];
  for (let i = 0; i < n; i++) if (peval(rev, gpow(2, i)) === 0) pos.push(n - 1 - i);
  if (pos.length !== errs) throw new Error('rs: locator mismatch');
  // Форни
  const coefPos = pos.map((p) => n - 1 - p);
  let eLoc = [1];
  for (const i of coefPos) eLoc = pmul(eLoc, padd([1], [gpow(2, i), 0]));
  const sr = synd.slice().reverse();
  const [, rem] = pdiv(pmul(sr, eLoc), [1].concat(new Array(eLoc.length).fill(0)));
  const errEval = rem.slice().reverse();
  const X = coefPos.map((c) => gpow(2, -(255 - c)));
  const E = new Array(n).fill(0);
  for (let i = 0; i < X.length; i++) {
    const Xi = X[i]; const XiInv = ginv(Xi);
    let prime = 1;
    for (let j = 0; j < X.length; j++) if (j !== i) prime = gmul(prime, 1 ^ gmul(XiInv, X[j]));
    let y = peval(errEval.slice().reverse(), XiInv);
    y = gmul(Xi, y);
    if (prime === 0) throw new Error('rs: forney');
    E[pos[i]] = gdiv(y, prime);
  }
  const fixedMsg = msg.map((v, i) => v ^ E[i]);
  if (syndromes(fixedMsg, nsym).some((v) => v !== 0)) throw new Error('rs: uncorrectable');
  return { data: Uint8Array.from(fixedMsg.slice(0, n - nsym)), fixed: errs };
}

/* ───────────── Сетка ───────────── */
// Сетка n×n (n нечётное): верхняя строка внутри рамки — калибровочная (16 состояний по кругу), остальное — данные.
export function gridLayout(n) {
  const cells = n * (n - 1);
  const totalBytes = Math.floor((cells * FORMAT.bitsPerCell) / 8);
  const blocks = Math.max(1, Math.ceil(totalBytes / 255));
  const blockLen = Math.floor(totalBytes / blocks);
  const capacity = blocks * (blockLen - FORMAT.nsym);
  return { n, cells, totalBytes, blocks, blockLen, capacity };
}

export function chooseGrid(streamBytes) {
  let n = 17;
  while (gridLayout(n).capacity < streamBytes) n += 2;
  return gridLayout(n);
}

// Поток данных → interleaved RS-блоки длиной totalBytes
function protect(stream, L) {
  const k = L.blockLen - FORMAT.nsym;
  const out = new Uint8Array(L.totalBytes);
  const padded = new Uint8Array(L.blocks * k);
  padded.set(stream);
  for (let b = 0; b < L.blocks; b++) {
    const cw = rsEncode(padded.subarray(b * k, b * k + k), FORMAT.nsym);
    for (let p = 0; p < L.blockLen; p++) out[p * L.blocks + b] = cw[p];
  }
  // хвост (если totalBytes не делится на blocks) — псевдослучайный, чтобы картинка была ровной
  for (let i = L.blocks * L.blockLen, s = 0x5a; i < L.totalBytes; i++) { s = (s * 73 + 41) & 255; out[i] = s; }
  return out;
}

function unprotect(raw, L) {
  const k = L.blockLen - FORMAT.nsym;
  const out = new Uint8Array(L.blocks * k);
  let fixed = 0; const cw = new Uint8Array(L.blockLen);
  for (let b = 0; b < L.blocks; b++) {
    for (let p = 0; p < L.blockLen; p++) cw[p] = raw[p * L.blocks + b];
    const r = rsDecode(cw, FORMAT.nsym);
    fixed += r.fixed;
    out.set(r.data, b * k);
  }
  return { stream: out, fixed };
}

/* ───────────── Рисование ───────────── */
// Маска клетки: где лежит треугольник для ориентации o (0 — угол слева сверху, 1 — справа сверху, 2 — справа снизу, 3 — слева снизу)
const MASKS = new Map();
function cellMasks(c) {
  if (MASKS.has(c)) return MASKS.get(c);
  const inset = c >= 8 ? 0.09 : c >= 6 ? 0.06 : 0;
  const gap = c >= 8 ? 0.10 : c >= 6 ? 0.06 : 0;
  const masks = [0, 1, 2, 3].map((o) => {
    const m = new Uint8Array(c * c);
    for (let y = 0; y < c; y++) for (let x = 0; x < c; x++) {
      let u = (x + 0.5) / c; let v = (y + 0.5) / c;
      if (o === 1 || o === 2) u = 1 - u;
      if (o === 2 || o === 3) v = 1 - v;
      const inside = u + v < 1 - gap && u > inset && v > inset;
      m[y * c + x] = inside ? 1 : 0;
    }
    return m;
  });
  MASKS.set(c, masks);
  return masks;
}

// Байты → состояния клеток (по 4 бита, старший полубайт первым)
function bytesToStates(bytes, count) {
  const s = new Uint8Array(count);
  for (let i = 0; i < count; i++) {
    const b = bytes[i >> 1];
    s[i] = (i & 1) ? (b & 15) : (b >> 4);
  }
  return s;
}

export function render(protectedBytes, L, cellPx) {
  const c = cellPx; const q = FORMAT.quiet; const n = L.n;
  const side = (n + 2 + 2 * q) * c;
  const rgba = new Uint8ClampedArray(side * side * 4);
  const [pr, pg, pb] = PALETTE.paper;
  for (let i = 0; i < rgba.length; i += 4) { rgba[i] = pr; rgba[i + 1] = pg; rgba[i + 2] = pb; rgba[i + 3] = 255; }
  const masks = cellMasks(c);
  const fill = (cx, cy, col, mask) => {
    const x0 = (q + cx) * c; const y0 = (q + cy) * c;
    for (let y = 0; y < c; y++) {
      let p = ((y0 + y) * side + x0) * 4;
      for (let x = 0; x < c; x++, p += 4) {
        if (!mask || mask[y * c + x]) { rgba[p] = col[0]; rgba[p + 1] = col[1]; rgba[p + 2] = col[2]; }
      }
    }
  };
  const dark = PALETTE.inks[0];
  const W = n + 2;
  for (let k = 0; k < W; k++) {
    if (k % 2 === 0) { fill(k, 0, dark); fill(0, k, dark); }
    fill(k, W - 1, dark); fill(W - 1, k, dark);
  }
  const data = bytesToStates(protectedBytes, L.cells);
  for (let row = 0; row < n; row++) {
    for (let col = 0; col < n; col++) {
      const st = row === 0 ? (col % 16) : data[(row - 1) * n + col];
      fill(1 + col, 1 + row, PALETTE.inks[st >> 2], masks[st & 3]);
    }
  }
  return { width: side, height: side, rgba };
}

/* ───────────── Чтение картинки ───────────── */
function makeReader(rgba, w, h) {
  const bg = [0, 0, 0];
  // фон — медиана по четырём углам
  const corners = [[1, 1], [w - 2, 1], [1, h - 2], [w - 2, h - 2]].map(([x, y]) => { const p = (y * w + x) * 4; return [rgba[p], rgba[p + 1], rgba[p + 2]]; });
  for (let k = 0; k < 3; k++) bg[k] = corners.map((c) => c[k]).sort((a, b) => a - b)[1];
  const dist2 = (p) => { const dr = rgba[p] - bg[0]; const dg = rgba[p + 1] - bg[1]; const db = rgba[p + 2] - bg[2]; return dr * dr + dg * dg + db * db; };
  const T = 70 * 70;
  const mark = (x, y) => dist2((y * w + x) * 4) > T;
  return { bg, mark, dist2 };
}

function locate(rgba, w, h, R) {
  // рамка: ограничивающий прямоугольник «краски» по строкам и столбцам, где отметок не меньше 3
  const rowCnt = new Uint32Array(h); const colCnt = new Uint32Array(w);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (R.mark(x, y)) { rowCnt[y]++; colCnt[x]++; }
  const first = (a, min) => { for (let i = 0; i < a.length; i++) if (a[i] >= min) return i; return -1; };
  const last = (a, min) => { for (let i = a.length - 1; i >= 0; i--) if (a[i] >= min) return i; return -1; };
  const x0 = first(colCnt, 3); const x1 = last(colCnt, 3); const y0 = first(rowCnt, 3); const y1 = last(rowCnt, 3);
  if (x0 < 0 || y0 < 0 || x1 - x0 < 20 || y1 - y0 < 20) throw new Error('frame: not found');
  // ширина угловой клетки по верхней строке
  const runAt = (y) => { let x = x0; while (x <= x1 && R.mark(x, y)) x++; return x - x0; };
  let c = runAt(y0 + 1);
  c = Math.max(1, runAt(Math.min(y1, y0 + Math.max(1, Math.floor(c / 2)))));
  // считаем тёмные отрезки разметки по верхней строке и левому столбцу
  const countRuns = (get, len) => { let runs = 0; let prev = false; for (let i = 0; i < len; i++) { const m = get(i); if (m && !prev) runs++; prev = m; } return runs; };
  const ty = y0 + Math.floor(c / 2); const tx = x0 + Math.floor(c / 2);
  const kx = countRuns((i) => R.mark(x0 + i, ty), x1 - x0 + 1);
  const ky = countRuns((i) => R.mark(tx, y0 + i), y1 - y0 + 1);
  const Wc = 2 * kx - 1; const Hc = 2 * ky - 1;
  if (Wc !== Hc || Wc < 19) throw new Error(`frame: timing ${Wc}x${Hc}`);
  return { x0, y0, px: (x1 - x0 + 1) / Wc, py: (y1 - y0 + 1) / Hc, n: Wc - 2 };
}

export function readImage(rgba, w, h) {
  const R = makeReader(rgba, w, h);
  const G = locate(rgba, w, h, R);
  const n = G.n; const L = gridLayout(n);
  const rad = Math.max(0, Math.floor(Math.min(G.px, G.py) * 0.07));
  const sample = (fx, fy) => {
    const cx = Math.round(fx); const cy = Math.round(fy);
    let r = 0, g = 0, b = 0, k = 0;
    for (let dy = -rad; dy <= rad; dy++) for (let dx = -rad; dx <= rad; dx++) {
      const x = Math.min(w - 1, Math.max(0, cx + dx)); const y = Math.min(h - 1, Math.max(0, cy + dy));
      const p = (y * w + x) * 4; r += rgba[p]; g += rgba[p + 1]; b += rgba[p + 2]; k++;
    }
    return [r / k, g / k, b / k];
  };
  const pts = [[0.27, 0.27], [0.73, 0.27], [0.73, 0.73], [0.27, 0.73]];
  const cellSamples = (col, row) => {
    const bx = G.x0 + (1 + col) * G.px; const by = G.y0 + (1 + row) * G.py;
    return pts.map(([u, v]) => sample(bx + u * G.px - 0.5, by + v * G.py - 0.5));
  };
  const d2 = (a, b) => (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2;
  const inkScore = (s) => Math.sqrt(d2(s, R.bg));
  const orient = (S) => {
    let best = 0; let bv = -Infinity;
    for (let o = 0; o < 4; o++) { const v = inkScore(S[o]) - inkScore(S[(o + 2) & 3]); if (v > bv) { bv = v; best = o; } }
    return best;
  };
  // калибровка красок по первой строке
  const acc = [0, 1, 2, 3].map(() => [0, 0, 0, 0]);
  for (let col = 0; col < n; col++) {
    const st = col % 16; const S = cellSamples(col, 0); const s = S[st & 3]; const a = acc[st >> 2];
    a[0] += s[0]; a[1] += s[1]; a[2] += s[2]; a[3]++;
  }
  const inks = acc.map((a) => [a[0] / a[3], a[1] / a[3], a[2] / a[3]]);
  const states = new Uint8Array(L.cells);
  for (let row = 1; row < n; row++) for (let col = 0; col < n; col++) {
    const S = cellSamples(col, row); const o = orient(S); const s = S[o];
    let ci = 0; let cd = Infinity;
    for (let k = 0; k < 4; k++) { const dd = d2(s, inks[k]); if (dd < cd) { cd = dd; ci = k; } }
    states[(row - 1) * n + col] = (ci << 2) | o;
  }
  const bytes = new Uint8Array(L.totalBytes);
  for (let i = 0; i < L.totalBytes; i++) bytes[i] = (states[2 * i] << 4) | states[2 * i + 1];
  return { bytes, layout: L, grid: G };
}

/* ───────────── Шифрование и упаковка ───────────── */
const subtle = globalThis.crypto.subtle;
const enc = new TextEncoder(); const dec = new TextDecoder();

async function deriveKey(password, salt, iterations) {
  const base = await subtle.importKey('raw', enc.encode(password), 'PBKDF2', false, ['deriveKey']);
  return subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}

async function streamThrough(bytes, ts) {
  const s = new Blob([bytes]).stream().pipeThrough(ts);
  return new Uint8Array(await new Response(s).arrayBuffer());
}
const canCompress = typeof CompressionStream !== 'undefined';

function u32(v) { return [(v >>> 24) & 255, (v >>> 16) & 255, (v >>> 8) & 255, v & 255]; }
function rd32(a, o) { return ((a[o] << 24) | (a[o + 1] << 16) | (a[o + 2] << 8) | a[o + 3]) >>> 0; }

export async function seal({ name = '', bytes, password, iterations = FORMAT.pbkdf2Iterations }) {
  const t = {}; let t0 = performance.now();
  let body = bytes; let flags = 0;
  if (canCompress && bytes.length > 64) {
    const z = await streamThrough(bytes, new CompressionStream('deflate-raw'));
    if (z.length < bytes.length) { body = z; flags |= 1; }
  }
  t.compress = performance.now() - t0;
  const nameB = enc.encode(name).slice(0, 200);
  const plain = new Uint8Array(2 + nameB.length + body.length);
  plain[0] = flags; plain[1] = nameB.length; plain.set(nameB, 2); plain.set(body, 2 + nameB.length);
  const salt = globalThis.crypto.getRandomValues(new Uint8Array(16));
  const iv = globalThis.crypto.getRandomValues(new Uint8Array(12));
  t0 = performance.now();
  const key = await deriveKey(password, salt, iterations);
  t.kdf = performance.now() - t0;
  const ctLen = plain.length + 16;
  const header = Uint8Array.from([...FORMAT.magic, FORMAT.version, ...u32(iterations), ...salt, ...iv, ...u32(ctLen)]);
  t0 = performance.now();
  const ct = new Uint8Array(await subtle.encrypt({ name: 'AES-GCM', iv, additionalData: header }, key, plain));
  t.encrypt = performance.now() - t0;
  const stream = new Uint8Array(header.length + ct.length);
  stream.set(header); stream.set(ct, header.length);
  return { stream, compressed: !!(flags & 1), timings: t };
}

export async function open(stream, password) {
  const t = {};
  const m = FORMAT.magic;
  if (stream[0] !== m[0] || stream[1] !== m[1] || stream[2] !== m[2]) throw new Error('header: not a glyph');
  if (stream[3] !== FORMAT.version) throw new Error('header: version');
  const iterations = rd32(stream, 4);
  if (iterations < 1000 || iterations > 10_000_000) throw new Error('header: iterations');
  const salt = stream.slice(8, 24); const iv = stream.slice(24, 36); const ctLen = rd32(stream, 36);
  if (40 + ctLen > stream.length) throw new Error('header: length');
  const header = stream.slice(0, 40);
  let t0 = performance.now();
  const key = await deriveKey(password, salt, iterations);
  t.kdf = performance.now() - t0;
  t0 = performance.now();
  let plain;
  try {
    plain = new Uint8Array(await subtle.decrypt({ name: 'AES-GCM', iv, additionalData: header }, key, stream.slice(40, 40 + ctLen)));
  } catch {
    const e = new Error('wrong password'); e.code = 'BAD_PASSWORD'; throw e;
  }
  t.decrypt = performance.now() - t0;
  const flags = plain[0]; const nl = plain[1];
  const name = dec.decode(plain.slice(2, 2 + nl));
  let body = plain.slice(2 + nl);
  t0 = performance.now();
  if (flags & 1) body = await streamThrough(body, new DecompressionStream('deflate-raw'));
  t.decompress = performance.now() - t0;
  return { name, bytes: body, timings: t };
}

/* ───────────── Целиком ───────────── */
export async function encodeToGlyph({ name, bytes, password, cellPx = 6, iterations }) {
  const sealed = await seal({ name, bytes, password, iterations });
  let t0 = performance.now();
  const L = chooseGrid(sealed.stream.length);
  const prot = protect(sealed.stream, L);
  const tRS = performance.now() - t0;
  t0 = performance.now();
  const img = render(prot, L, cellPx);
  const tDraw = performance.now() - t0;
  return { ...img, layout: L, streamBytes: sealed.stream.length, compressed: sealed.compressed,
    timings: { ...sealed.timings, rs: tRS, draw: tDraw } };
}

export async function decodeFromGlyph({ rgba, width, height, password }) {
  let t0 = performance.now();
  const { bytes, layout } = readImage(rgba, width, height);
  const tRead = performance.now() - t0;
  t0 = performance.now();
  const { stream, fixed } = unprotect(bytes, layout);
  const tRS = performance.now() - t0;
  const res = await open(stream, password);
  return { ...res, layout, fixed, timings: { ...res.timings, read: tRead, rs: tRS } };
}
