import { encodeToGlyph, decodeFromGlyph, gridLayout, PALETTE, FORMAT } from './codec.js';

const $ = (s) => document.querySelector(s);
const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
document.documentElement.classList.add('js');
const MAX_SIDE = 4096;

const fmtBytes = (n) => n < 1024 ? `${n} Б` : n < 1048576 ? `${(n / 1024).toFixed(n < 10240 ? 1 : 0).replace('.', ',')} КБ` : `${(n / 1048576).toFixed(1).replace('.', ',')} МБ`;
const fmtInt = (n) => n.toLocaleString('ru-RU');
const ms = (v) => v < 10 ? `${v.toFixed(1).replace('.', ',')} мс` : `${Math.round(v)} мс`;
async function sha256(bytes) {
  const h = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
  return [...h].map((b) => b.toString(16).padStart(2, '0')).join('');
}
/* ── Реестр на Gno.land: в цепочку уходит только SHA-256 картинки ── */
const LEDGER = {
  web: 'https://onyx.testnets.gno.land', net: 'onyx-1, тестовая',
  path: '/r/g1wf4lxcp0m69z2rqssqac09qkujypt02efwjem7/glyphvault',
};
async function showLedger(pre, blob) {
  const h = await sha256(new Uint8Array(await blob.arrayBuffer()));
  $(`#${pre}Hash`).textContent = h;
  $(`#${pre}SealLink`).href = `${LEDGER.web}${LEDGER.path}$help&func=SealHash&hash=${h}`;
  $(`#${pre}CheckLink`).href = `${LEDGER.web}${LEDGER.path}:seal/${h}`;
  $(`#${pre}Net`).textContent = LEDGER.net;
  $(`#${pre}Ledger`).hidden = false;
}

function facts(el, rows) {
  el.innerHTML = '';
  for (const [k, v] of rows) {
    const dt = document.createElement('dt'); dt.textContent = k;
    const dd = document.createElement('dd'); dd.textContent = v;
    el.append(dt, dd);
  }
}
const say = (el, text, kind = '') => { el.textContent = text; el.className = `msg ${kind}`; };

/* ── PNG через canvas ── */
async function rgbaToPng(img) {
  const c = document.createElement('canvas'); c.width = img.width; c.height = img.height;
  c.getContext('2d').putImageData(new ImageData(img.rgba, img.width, img.height), 0, 0);
  const blob = await new Promise((res, rej) => c.toBlob((b) => b ? res(b) : rej(new Error('png')), 'image/png'));
  c.width = c.height = 0;
  return blob;
}
async function blobToRgba(blob) {
  const bmp = await createImageBitmap(blob, { colorSpaceConversion: 'none', premultiplyAlpha: 'none' });
  const c = document.createElement('canvas'); c.width = bmp.width; c.height = bmp.height;
  const ctx = c.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(bmp, 0, 0);
  const d = ctx.getImageData(0, 0, bmp.width, bmp.height);
  c.width = c.height = 0; bmp.close?.();
  return { rgba: d.data, width: d.width, height: d.height };
}

// Наибольший файл, который влезает в картинку стороной MAX_SIDE при данной клетке
function maxFileBytes(cellPx) {
  let n = Math.floor(MAX_SIDE / cellPx) - 2 - 2 * FORMAT.quiet;
  if (n % 2 === 0) n--;
  return gridLayout(n).capacity - FORMAT.headerLen - 16 - 2 - 60;
}
function sideFor(streamBytes, cellPx) {
  let n = 17; while (gridLayout(n).capacity < streamBytes) n += 2;
  return (n + 2 + 2 * FORMAT.quiet) * cellPx;
}

/* ── Запечатать ── */
let src = 'file'; let sealFileObj = null; let sealUrl = null;
const cellPx = () => Number(document.querySelector('input[name=cell]:checked').value);
const updLimit = () => { $('#sealLimit').textContent = fmtBytes(maxFileBytes(cellPx())); if (!sealFileObj) $('#sealFileInfo').innerHTML = `до <span id="sealLimit">${fmtBytes(maxFileBytes(cellPx()))}</span> при клетке ${cellPx()} px`; };
document.querySelectorAll('input[name=cell]').forEach((r) => r.addEventListener('change', updLimit));
updLimit();
document.querySelectorAll('.seg button').forEach((b) => b.addEventListener('click', () => {
  src = b.dataset.src;
  document.querySelectorAll('.seg button').forEach((x) => x.setAttribute('aria-selected', String(x === b)));
  document.querySelectorAll('[data-pane]').forEach((p) => { p.hidden = p.dataset.pane !== src; });
}));
function bindDrop(drop, input, onFile) {
  ['dragenter', 'dragover'].forEach((e) => drop.addEventListener(e, (ev) => { ev.preventDefault(); drop.classList.add('over'); }));
  ['dragleave', 'drop'].forEach((e) => drop.addEventListener(e, () => drop.classList.remove('over')));
  drop.addEventListener('drop', (ev) => { ev.preventDefault(); const f = ev.dataTransfer.files[0]; if (f) onFile(f); });
  input.addEventListener('change', () => { if (input.files[0]) onFile(input.files[0]); });
}
bindDrop($('#sealDrop'), $('#sealFile'), (f) => { sealFileObj = f; $('#sealFileInfo').textContent = `${f.name} · ${fmtBytes(f.size)}`; });

$('#sealForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const msg = $('#sealMsg'); const pass = $('#sealPass').value;
  let name; let bytes;
  if (src === 'text') {
    const t = $('#sealText').value; if (!t) return say(msg, 'Впишите текст.', 'err');
    name = 'tekst.txt'; bytes = new TextEncoder().encode(t);
  } else {
    if (!sealFileObj) return say(msg, 'Выберите файл.', 'err');
    name = sealFileObj.name; bytes = new Uint8Array(await sealFileObj.arrayBuffer());
  }
  if (!pass) return say(msg, 'Нужен пароль.', 'err');
  const c = cellPx();
  if (bytes.length > maxFileBytes(c) * 1.02 && sideFor(bytes.length + 120, c) > MAX_SIDE) {
    return say(msg, `Файл больше ${fmtBytes(maxFileBytes(c))}: при клетке ${c} px картинка выйдет больше ${MAX_SIDE} px. Выберите клетку 4 px или файл поменьше.`, 'err');
  }
  $('#sealBtn').disabled = true; say(msg, 'Вывожу ключ из пароля и рисую табличку…');
  try {
    const t0 = performance.now();
    const img = await encodeToGlyph({ name, bytes, password: pass, cellPx: c });
    if (img.width > MAX_SIDE) throw new Error(`Картинка вышла ${img.width} px, это больше ${MAX_SIDE}. Выберите клетку меньше.`);
    const t1 = performance.now();
    const png = await rgbaToPng(img);
    const tPng = performance.now() - t1; const total = performance.now() - t0;
    if (sealUrl) URL.revokeObjectURL(sealUrl);
    sealUrl = URL.createObjectURL(png);
    $('#sealImg').src = sealUrl;
    const dl = $('#sealDl'); dl.href = sealUrl; dl.download = `${name.replace(/\.[^.]+$/, '') || 'tablichka'}.glyph.png`;
    const tm = img.timings;
    facts($('#sealFacts'), [
      ['Исходный файл', `${name} · ${fmtBytes(bytes.length)}`],
      ['SHA-256 файла', await sha256(bytes)],
      ['Сжатие deflate', img.compressed ? 'сработало, данные повторялись' : 'не помогло, записано как есть'],
      ['Сетка', `${img.layout.n}×${img.layout.n} клеток, ${img.layout.blocks} блок(ов) Рида — Соломона`],
      ['Картинка', `${img.width}×${img.height} px · PNG ${fmtBytes(png.size)}`],
      ['Ключ из пароля', ms(tm.kdf)],
      ['Шифр, коррекция, рисунок', `${ms(tm.compress + tm.encrypt)} · ${ms(tm.rs)} · ${ms(tm.draw)}`],
      ['Сборка PNG', ms(tPng)],
      ['Всего', ms(total)],
    ]);
    await showLedger('seal', png);
    $('#sealResult').hidden = false;
    say(msg, 'Готово. Скачайте PNG и сохраните пароль отдельно.', 'okmsg');
  } catch (err) {
    say(msg, err.message || 'Не получилось.', 'err');
  } finally { $('#sealBtn').disabled = false; }
});

/* ── Раскрыть ── */
let openBlob = null; let openUrl = null;
bindDrop($('#openDrop'), $('#openFile'), (f) => { openBlob = f; $('#openFileInfo').textContent = `${f.name} · ${fmtBytes(f.size)}`; });
async function useHero() {
  openBlob = await (await fetch('tablichka.png')).blob();
  $('#openFileInfo').textContent = 'tablichka.png · табличка из начала страницы';
  $('#openPass').value = 'клинопись';
}
$('#useHero').addEventListener('click', (e) => { e.preventDefault(); e.stopPropagation(); useHero(); });
document.querySelector('[data-demo]').addEventListener('click', () => useHero());

$('#openForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const msg = $('#openMsg'); const pass = $('#openPass').value;
  if (!openBlob) return say(msg, 'Выберите PNG-табличку.', 'err');
  if (!pass) return say(msg, 'Нужен пароль.', 'err');
  $('#openBtn').disabled = true; say(msg, 'Читаю клетки и вывожу ключ…');
  $('#openResult').hidden = true;
  try {
    const t0 = performance.now();
    const img = await blobToRgba(openBlob);
    const tLoad = performance.now() - t0;
    const res = await decodeFromGlyph({ ...img, password: pass });
    const total = performance.now() - t0;
    if (openUrl) URL.revokeObjectURL(openUrl);
    openUrl = URL.createObjectURL(new Blob([res.bytes]));
    const dl = $('#openDl'); dl.href = openUrl; dl.download = res.name || 'fail.bin';
    const pre = $('#openText');
    const looksText = res.bytes.length < 20000 && /\.(txt|md|csv|json)$/i.test(res.name);
    pre.hidden = !looksText; if (looksText) pre.textContent = new TextDecoder().decode(res.bytes);
    const tm = res.timings;
    facts($('#openFacts'), [
      ['Файл', `${res.name} · ${fmtBytes(res.bytes.length)}`],
      ['SHA-256 файла', await sha256(res.bytes)],
      ['Исправлено байт', String(res.fixed)],
      ['Сетка', `${res.layout.n}×${res.layout.n}`],
      ['Ключ из пароля', ms(tm.kdf)],
      ['Чтение клеток, коррекция, шифр', `${ms(tLoad + tm.read)} · ${ms(tm.rs)} · ${ms(tm.decrypt + tm.decompress)}`],
      ['Всего', ms(total)],
    ]);
    await showLedger('open', openBlob);
    $('#openResult').hidden = false;
    say(msg, 'Пароль подошёл, файл восстановлен.', 'okmsg');
  } catch (err) {
    const m = err.code === 'BAD_PASSWORD' ? 'Пароль не подходит, или табличку подменили.'
      : /^rs:/.test(err.message) ? 'Картинка повреждена сильнее, чем может исправить коррекция.'
      : /^frame|^header/.test(err.message) ? 'Не нашёл табличку на картинке. Нужен PNG, сохранённый этой страницей.'
      : (err.message || 'Не получилось.');
    say(msg, m, 'err');
  } finally { $('#openBtn').disabled = false; }
});

/* ── Легенда 16 состояний ── */
(() => {
  const L = $('#legend'); const names = ['графит', 'киноварь', 'кобальт', 'малахит'];
  for (let s = 0; s < 16; s++) {
    const f = document.createElement('figure'); const c = document.createElement('canvas'); c.width = c.height = 22;
    const x = c.getContext('2d'); const col = PALETTE.inks[s >> 2]; x.fillStyle = `rgb(${col})`;
    const o = s & 3; const p = [[2, 2], [20, 2], [20, 20], [2, 20]];
    x.beginPath(); x.moveTo(...p[o]); x.lineTo(...p[(o + 1) & 3]); x.lineTo(...p[(o + 3) & 3]); x.closePath(); x.fill();
    c.setAttribute('role', 'img'); c.setAttribute('aria-label', `${names[s >> 2]}, угол ${o + 1}`);
    const cap = document.createElement('figcaption'); cap.textContent = s.toString(2).padStart(4, '0');
    f.append(c, cap); L.append(f);
  }
})();

/* ── Ёмкость против QR ── */
(async () => {
  const qr = await (await fetch('qrcap.json')).json();
  const tb = $('#capTable tbody');
  const payload = (n) => gridLayout(n).capacity - FORMAT.headerLen - 16 - 2; // случайный файл без имени
  for (const side of [21, 37, 57, 97, 137, 177, 301, 487]) {
    const v = (side - 17) / 4; const q = v <= 40 ? qr.L[v - 1] : null;
    const ours = payload(side - 2);
    const tr = document.createElement('tr');
    const px = `${(side + 2 * FORMAT.quiet) * 6} px`;
    const cells = [`${side}${q ? ` · v${v}` : ''}`, px, q ? fmtInt(q) : 'нет', fmtInt(ours), q ? `×${(ours / q).toFixed(1).replace('.', ',')}` : `${Math.ceil(ours / 2953)} шт. v40`];
    cells.forEach((t, i) => { const td = document.createElement('td'); td.textContent = t; if (i === 4 && q) td.className = 'win'; if (!q && (i === 2)) td.className = 'na'; tr.append(td); });
    tb.append(tr);
  }
})();

/* ── Скорость ── */
const SIZES = [1024, 10240, 102400];
function speedRows(data, label) {
  const tb = $('#speedTable tbody'); tb.innerHTML = '';
  for (const r of data.rows) {
    const tr = document.createElement('tr');
    [fmtBytes(r.size), ms(r.kdf), ms(r.seal), ms(r.open), `${r.n}×${r.n}`].forEach((t) => { const td = document.createElement('td'); td.textContent = t; tr.append(td); });
    tb.append(tr);
  }
  $('#speedNote').textContent = label;
}
fetch('speed-ref.json').then((r) => r.ok ? r.json() : null).then((d) => {
  if (d) speedRows(d, `Замерено ${d.when} в ${d.where}. Запечатать и раскрыть — без вывода ключа, вместе со сборкой и чтением PNG; клетка 6 px, файл случайный.`);
}).catch(() => {});

export async function runBench() {
  const rows = [];
  for (const size of SIZES) {
    const bytes = new Uint8Array(size);
    for (let o = 0; o < size; o += 65536) crypto.getRandomValues(bytes.subarray(o, Math.min(size, o + 65536)));
    const t0 = performance.now();
    const img = await encodeToGlyph({ name: 'b.bin', bytes, password: 'замер', cellPx: 6 });
    const png = await rgbaToPng(img);
    const seal = performance.now() - t0 - img.timings.kdf;
    const t1 = performance.now();
    const back = await decodeFromGlyph({ ...(await blobToRgba(png)), password: 'замер' });
    const open = performance.now() - t1 - back.timings.kdf;
    if (back.bytes.length !== size || back.bytes.some((b, i) => b !== bytes[i])) throw new Error('mismatch');
    rows.push({ size, kdf: (img.timings.kdf + back.timings.kdf) / 2, seal, open, n: img.layout.n });
  }
  return { rows };
}
window.glyphBench = runBench;
$('#benchBtn').addEventListener('click', async () => {
  const b = $('#benchBtn'); b.disabled = true; b.textContent = 'Замеряю…';
  try {
    const d = await runBench();
    speedRows(d, `Замерено сейчас на вашем устройстве: ${navigator.userAgent.match(/(Firefox|Edg|OPR|Chrome|Safari)\/[\d.]+/)?.[0] || 'браузер'}. Каждый файл прошёл туда и обратно байт в байт.`);
  } catch (e) { $('#speedNote').textContent = `Замер сорвался: ${e.message}`; }
  b.disabled = false; b.textContent = 'Замерить ещё раз';
});

/* ── Движение ── */
requestAnimationFrame(() => document.documentElement.classList.add('ready'));
// клинья «вдавливаются» по порядку записи: поверх готовой картинки лежит бумага, она исчезает клетка за клеткой
(() => {
  const img = $('#heroImg'); const cv = $('#heroPress');
  if (reduced) { cv.remove(); return; }
  const cells = 27 + 2 + 2 * FORMAT.quiet; const S = 396; const c = S / cells;
  cv.width = S; cv.height = S; const x = cv.getContext('2d');
  x.fillStyle = `rgb(${PALETTE.paper})`; x.fillRect(0, 0, S, S);
  const order = [];
  for (let r = 0; r < cells; r++) for (let k = 0; k < cells; k++) order.push([k, r, (k + r) / (2 * cells)]);
  const dur = 1500; let t0 = null;
  const step = (t) => {
    if (t0 === null) t0 = t;
    const p = Math.min(1, (t - t0) / dur);
    const e = 1 - Math.pow(1 - p, 3);
    for (const o of order) if (!o[3] && o[2] <= e * 1.02) { x.clearRect(o[0] * c, o[1] * c, c + 0.5, c + 0.5); o[3] = 1; }
    if (p < 1) requestAnimationFrame(step); else cv.remove();
  };
  const go = () => requestAnimationFrame(step);
  img.complete ? go() : img.addEventListener('load', go);
})();
// строки протокола раскрываются по линейке, числа в таблицах — без подсчёта, они должны читаться сразу
(() => {
  const els = document.querySelectorAll('.row .row-body > *');
  if (reduced || !('IntersectionObserver' in window)) return;
  const io = new IntersectionObserver((ents) => ents.forEach((en) => { if (en.isIntersecting) { en.target.classList.add('in'); io.unobserve(en.target); } }), { rootMargin: '0px 0px -8% 0px' });
  els.forEach((el, i) => { el.classList.add('reveal'); el.style.transitionDelay = `${(i % 4) * 60}ms`; io.observe(el); });
})();
// липкая кнопка: со второго экрана
(() => {
  const b = $('#stickyCta');
  // у подвала с контактами панель уезжает, чтобы не закрывать телефон и мессенджеры
  let footIn = false;
  new IntersectionObserver(([en]) => { footIn = en.isIntersecting; upd(); }, { threshold: 0.35 }).observe($('#contact'));
  function upd() { b.classList.toggle('on', window.scrollY > window.innerHeight * 0.6 && !footIn); }
  addEventListener('scroll', upd, { passive: true }); upd();
})();
