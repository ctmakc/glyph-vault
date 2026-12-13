import { encodeToGlyph, decodeFromGlyph, PALETTE, FORMAT } from './codec.js';
import { SCRIPTS } from './scripts-data.js';

const $ = (s, r = document) => r.querySelector(s);
const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
document.documentElement.classList.add('js');
const enc = new TextEncoder();
const CELL = 8;
const RULER_MAX = 12;

const fmtBytes = (n) => n < 1024 ? `${n} Б` : `${(n / 1024).toFixed(1).replace('.', ',')} КБ`;
const hex = (b) => b.toString(16).toUpperCase().padStart(2, '0');
const cp = (ch) => `U+${ch.codePointAt(0).toString(16).toUpperCase().padStart(4, '0')}`;
const plural = (n, one, few, many) => { const m10 = n % 10; const m100 = n % 100; return m10 === 1 && m100 !== 11 ? one : m10 >= 2 && m10 <= 4 && (m100 < 12 || m100 > 14) ? few : many; };
async function sha256(bytes) {
  const h = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
  return [...h].map((b) => b.toString(16).padStart(2, '0')).join('');
}
function facts(el, rows) {
  el.innerHTML = '';
  for (const [k, v] of rows) {
    const dt = document.createElement('dt'); dt.textContent = k;
    const dd = document.createElement('dd');
    if (v && typeof v === 'object') dd.append(Object.assign(document.createElement('samp'), { textContent: v.samp })); else dd.textContent = v;
    el.append(dt, dd);
  }
}
const say = (el, text, kind = '') => { el.textContent = text; el.className = `msg ${kind}`; };
const fontClass = (k) => `f-${SCRIPTS[k].font}`;
const byFile = Object.fromEntries(Object.entries(SCRIPTS).map(([k, v]) => [v.file, k]));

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

/* ── Образцы: текст, подстрочник, линейка байтов ── */
function wsLabel(ch) { return ch === '\n' ? '↵ строка' : ch === ' ' ? 'пробел' : null; }
function fillSpec(key) {
  const s = SCRIPTS[key]; const art = $(`#sp-${key}`);
  const nat = $('.native', art);
  if (key === 'sumer') {
    nat.innerHTML = '';
    s.lines.forEach(([signs, tl], i) => {
      if (i === 0 || i === 4) { const h = document.createElement('p'); h.className = 'colh'; h.textContent = i === 0 ? 'столбец 1' : 'столбец 2'; h.style.gridRow = '1'; h.style.gridColumn = i === 0 ? '1' : '2'; nat.append(h); }
      const ln = document.createElement('div'); ln.className = 'ln';
      ln.style.gridColumn = i < 4 ? '1' : '2'; ln.style.gridRow = String((i % 4) + 2);
      ln.innerHTML = `<span class="n">${(i % 4) + 1}</span><span class="sg"></span><span class="tl"></span>`;
      $('.sg', ln).textContent = signs; $('.tl', ln).textContent = tl;
      nat.append(ln);
    });
  } else {
    nat.textContent = s.text;
  }
  const chars = Array.from(s.text);
  const bytes = enc.encode(s.text);
  const ruler = $('.ruler', art); ruler.innerHTML = '';
  const shown = chars.slice(0, RULER_MAX);
  for (const ch of shown) {
    const c = document.createElement('div'); c.className = 'rc';
    const g = document.createElement('span'); const ws = wsLabel(ch);
    g.className = `g ${ws ? 'ws' : fontClass(key)}`; g.textContent = ws || (ch === '.' ? '.' : ch);
    const p = document.createElement('code'); p.className = 'cp'; p.textContent = cp(ch);
    const by = document.createElement('code'); by.className = 'by';
    const bs = [...enc.encode(ch)];
    by.innerHTML = bs.map((b, i) => i === 0 ? `<b>${hex(b)}</b>` : hex(b)).join(' ');
    c.append(g, p, by); ruler.append(c);
  }
  if (chars.length > shown.length) {
    const rest = chars.length - shown.length;
    const m = document.createElement('div'); m.className = 'rc more';
    m.textContent = `и ещё ${rest} ${plural(rest, 'знак', 'знака', 'знаков')}`;
    ruler.append(m);
  }
  const per = [...new Set(chars.filter((c) => !wsLabel(c) && c !== '.').map((c) => enc.encode(c).length))];
  facts($('.spec-facts', art), [
    ['Знаков', `${chars.length} (кодовых точек Юникода)`],
    ['Байт UTF-8', `${bytes.length}; знак письменности — ${per.join(', ')} ${plural(per[0], 'байт', 'байта', 'байт')}`],
    ['Файл в табличке', s.file],
  ]);
}

let current = 'sumer';
const tabs = [...document.querySelectorAll('.seg-scripts [role=tab]')];
function pick(key, focus = false) {
  current = key;
  tabs.forEach((t) => { const on = t.dataset.key === key; t.setAttribute('aria-selected', String(on)); t.tabIndex = on ? 0 : -1; if (on && focus) t.focus(); });
  document.querySelectorAll('.spec').forEach((a) => { a.hidden = a.dataset.key !== key; });
  const s = SCRIPTS[key]; const n = enc.encode(s.text).length;
  $('#picked').innerHTML = '';
  $('#picked').append('Выбрано: ', Object.assign(document.createElement('b'), { textContent: `${s.tab}, ${s.lang}` }), ` · ${n} байт UTF-8 · клетка ${CELL} px`);
  $('#encResult').hidden = true; say($('#encMsg'), '');
}
tabs.forEach((t, i) => {
  t.addEventListener('click', () => pick(t.dataset.key));
  t.addEventListener('keydown', (e) => {
    const d = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
    if (d) { e.preventDefault(); pick(tabs[(i + d + tabs.length) % tabs.length].dataset.key, true); }
  });
});
Object.keys(SCRIPTS).forEach(fillSpec);
pick('sumer');

/* ── Записать ── */
let madeBlob = null; let madeUrl = null;
$('#encForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const msg = $('#encMsg'); const pass = $('#encPass').value;
  if (!pass) return say(msg, 'Нужен пароль.', 'err');
  const s = SCRIPTS[current]; const bytes = enc.encode(s.text);
  $('#encBtn').disabled = true; say(msg, 'Вывожу ключ из пароля и рисую табличку…');
  try {
    const t0 = performance.now();
    const img = await encodeToGlyph({ name: s.file, bytes, password: pass, cellPx: CELL });
    const png = await rgbaToPng(img);
    const total = performance.now() - t0;
    madeBlob = png;
    if (madeUrl) URL.revokeObjectURL(madeUrl);
    madeUrl = URL.createObjectURL(png);
    $('#encImg').src = madeUrl;
    const dl = $('#encDl'); dl.href = madeUrl; dl.download = s.file.replace(/\.txt$/, '.glyph.png');
    facts($('#encFacts'), [
      ['Текст', `${s.file} · ${bytes.length} байт UTF-8`],
      ['SHA-256 текста', { samp: await sha256(bytes) }],
      ['Сетка', `${img.layout.n}×${img.layout.n} клеток, по 4 бита в клетке`],
      ['Картинка', `${img.width}×${img.height} px · PNG ${fmtBytes(png.size)}`],
      ['Время', `${Math.round(total)} мс, из них ключ из пароля ${Math.round(img.timings.kdf)} мс`],
    ]);
    $('#encResult').hidden = false;
    $('#useMade').disabled = false;
    say(msg, 'Готово. Табличку можно скачать или сразу прочитать ниже.', 'okmsg');
  } catch (err) {
    say(msg, err.message || 'Не получилось.', 'err');
  } finally { $('#encBtn').disabled = false; }
});

/* ── Прочитать и сверить ── */
let decBlob = null;
function setDec(blob, label, pass) {
  decBlob = blob; $('#decInfo').textContent = label;
  if (pass !== undefined) $('#decPass').value = pass;
}
const drop = $('#decDrop'); const input = $('#decFile');
['dragenter', 'dragover'].forEach((ev) => drop.addEventListener(ev, (e) => { e.preventDefault(); drop.classList.add('over'); }));
['dragleave', 'drop'].forEach((ev) => drop.addEventListener(ev, () => drop.classList.remove('over')));
drop.addEventListener('drop', (e) => { e.preventDefault(); const f = e.dataTransfer.files[0]; if (f) setDec(f, `${f.name} · ${fmtBytes(f.size)}`); });
input.addEventListener('change', () => { const f = input.files[0]; if (f) setDec(f, `${f.name} · ${fmtBytes(f.size)}`); });
$('#useMade').addEventListener('click', () => { if (madeBlob) setDec(madeBlob, `${SCRIPTS[current].file.replace(/\.txt$/, '.glyph.png')} · записана выше`, $('#encPass').value); });
async function useHero() { setDec(await (await fetch('scripts-tablet.png')).blob(), 'scripts-tablet.png · из начала страницы', 'табличка'); }
$('#useHero').addEventListener('click', useHero);
document.querySelector('[data-demo]').addEventListener('click', () => useHero());
$('#encToCheck').addEventListener('click', () => $('#useMade').click());

function paintStrip(read, ref) {
  const strip = $('#strip'); strip.innerHTML = '';
  const n = Math.max(read.length, ref ? ref.length : 0);
  const cells = [];
  // первый байт знака плотнее, байты-продолжения (10xxxxxx) светлее: видно, что знак клинописи — 4 байта
  for (let i = 0; i < n; i++) {
    const c = document.createElement('i');
    const b = read[i];
    if (b !== undefined && (b & 0xC0) === 0x80) c.classList.add('c');
    strip.append(c); cells.push(c);
  }
  const verdictOf = (i) => !ref || (read[i] !== undefined && read[i] === ref[i]);
  const done = () => cells.forEach((c, i) => c.classList.add(verdictOf(i) ? 'ok' : 'no'));
  if (reduced) return done();
  const dur = 700; let t0 = null; let k = 0;
  const step = (t) => {
    if (t0 === null) t0 = t;
    const upto = Math.min(n, Math.ceil(((t - t0) / dur) * n));
    for (; k < upto; k++) cells[k].classList.add(verdictOf(k) ? 'ok' : 'no');
    if (k < n) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}

$('#decForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const msg = $('#decMsg'); const pass = $('#decPass').value;
  if (!decBlob) return say(msg, 'Выберите PNG-табличку или возьмите готовую.', 'err');
  if (!pass) return say(msg, 'Нужен пароль.', 'err');
  $('#decBtn').disabled = true; $('#decResult').hidden = true; say(msg, 'Читаю клетки и вывожу ключ…');
  try {
    const img = await blobToRgba(decBlob);
    const res = await decodeFromGlyph({ ...img, password: pass });
    const key = byFile[res.name];
    const ref = key ? enc.encode(SCRIPTS[key].text) : null;
    const out = $('#decText');
    out.className = `native native-out ${key ? fontClass(key) : 'f-cun'}`;
    out.lang = key === 'sumer' ? 'sux-Xsux' : key === 'iu' ? 'iu-Cans' : key === 'oc' ? 'ojs-Cans' : '';
    out.textContent = new TextDecoder('utf-8', { fatal: false }).decode(res.bytes);
    const same = ref && ref.length === res.bytes.length && ref.every((b, i) => b === res.bytes[i]);
    const diff = ref ? Array.from({ length: Math.max(ref.length, res.bytes.length) }, (_, i) => ref[i] !== res.bytes[i]).filter(Boolean).length : 0;
    $('#stripCap').textContent = `${res.bytes.length} ${plural(res.bytes.length, 'клетка', 'клетки', 'клеток')} — по одной на байт; светлые — продолжения знака в UTF-8`;
    $('#strip').setAttribute('aria-label', ref ? `${res.bytes.length - diff} из ${ref.length} байт совпали с исходным текстом` : `${res.bytes.length} байт прочитано`);
    $('#decResult').hidden = false;
    paintStrip(res.bytes, ref);
    const v = $('#verdict');
    if (!ref) { v.className = 'verdict'; v.textContent = `Прочитано ${res.bytes.length} байт. Это не одна из табличек страницы, сверять не с чем.`; }
    else if (same) { v.className = 'verdict ok'; v.textContent = `Байт в байт: ${ref.length} из ${ref.length} совпали с текстом «${SCRIPTS[key].tab}».`; }
    else { v.className = 'verdict bad'; v.textContent = `Расхождение: ${diff} ${plural(diff, 'байт', 'байта', 'байт')} из ${ref.length} отличаются.`; }
    const shaRead = await sha256(res.bytes);
    facts($('#decFacts'), [
      ['Файл в табличке', `${res.name} · ${res.bytes.length} байт`],
      ['SHA-256 прочитанного', { samp: shaRead }],
      ['SHA-256 исходного', ref ? { samp: await sha256(ref) } : 'нет исходного текста на странице'],
      ['Исправлено коррекцией', `${res.fixed} ${plural(res.fixed, 'байт', 'байта', 'байт')}`],
      ['Сетка', `${res.layout.n}×${res.layout.n}`],
    ]);
    say(msg, 'Пароль подошёл.', 'okmsg');
  } catch (err) {
    const m = err.code === 'BAD_PASSWORD' ? 'Пароль не подходит, или табличку подменили.'
      : /^rs:/.test(err.message) ? 'Картинка повреждена сильнее, чем может исправить коррекция.'
      : /^frame|^header/.test(err.message) ? 'Не нашёл табличку на картинке. Нужен PNG, сохранённый Глиф-сейфом.'
      : (err.message || 'Не получилось.');
    say(msg, m, 'err');
  } finally { $('#decBtn').disabled = false; }
});

/* ── Движение ── */
requestAnimationFrame(() => document.documentElement.classList.add('ready'));
// табличка в hero проявляется клетка за клеткой по порядку записи
(() => {
  const img = $('#heroImg'); const cv = $('#heroPress');
  if (reduced) { cv.remove(); return; }
  const cells = 21 + 2 + 2 * FORMAT.quiet; const S = 324; const c = S / cells;
  cv.width = S; cv.height = S; const x = cv.getContext('2d');
  x.fillStyle = `rgb(${PALETTE.paper})`; x.fillRect(0, 0, S, S);
  const order = [];
  for (let r = 0; r < cells; r++) for (let k = 0; k < cells; k++) order.push([k, r, (k + r) / (2 * cells)]);
  const dur = 1400; let t0 = null;
  const step = (t) => {
    if (t0 === null) t0 = t;
    const p = Math.min(1, (t - t0) / dur);
    const ez = 1 - Math.pow(1 - p, 3);
    for (const o of order) if (!o[3] && o[2] <= ez * 1.02) { x.clearRect(o[0] * c, o[1] * c, c + 0.5, c + 0.5); o[3] = 1; }
    if (p < 1) requestAnimationFrame(step); else cv.remove();
  };
  const go = () => setTimeout(() => requestAnimationFrame(step), 250);
  img.complete ? go() : img.addEventListener('load', go);
})();
// строки протокола раскрываются по линейке
(() => {
  const els = document.querySelectorAll('.row:not(.tool) .row-body > *:not(.spec):not(.seg)');
  if (reduced || !('IntersectionObserver' in window)) return;
  const io = new IntersectionObserver((ents) => ents.forEach((en) => { if (en.isIntersecting) { en.target.classList.add('in'); io.unobserve(en.target); } }), { rootMargin: '0px 0px -8% 0px' });
  els.forEach((el, i) => { el.classList.add('reveal'); el.style.transitionDelay = `${(i % 4) * 60}ms`; io.observe(el); });
})();
// липкая кнопка: со второго экрана, у подвала уезжает
(() => {
  // над формой записи панель прячется, чтобы на экране не было двух одинаковых кнопок
  const b = $('#stickyCta'); let footIn = false; let formIn = false;
  new IntersectionObserver(([en]) => { footIn = en.isIntersecting; upd(); }, { threshold: 0.35 }).observe($('#contact'));
  new IntersectionObserver(([en]) => { formIn = en.isIntersecting; upd(); }).observe($('#encBtn'));
  function upd() { b.classList.toggle('on', window.scrollY > window.innerHeight * 0.6 && !footIn && !formIn); }
  addEventListener('scroll', upd, { passive: true }); upd();
})();
