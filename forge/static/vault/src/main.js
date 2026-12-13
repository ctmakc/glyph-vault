// Glyph Vault for Confluence and Jira. The codec is the same file as on glyph.mmix.biz (../../../../site/codec.js).
import { encodeToGlyph, decodeFromGlyph, gridLayout, FORMAT } from '../../../../site/codec.js';
import { connect } from './host.js';

const $ = (s) => document.querySelector(s);
const CELL_PX = 6;          // survives JPEG 92 and ×0.75 scaling in the codec tests
const MAX_SIDE = 4096;
const MIN_PW = 8;
const enc = new TextEncoder();
const dec = new TextDecoder('utf-8', { fatal: true });

const fmtBytes = (n) => n < 1024 ? `${n} B` : n < 1048576 ? `${(n / 1024).toFixed(n < 10240 ? 1 : 0)} KB` : `${(n / 1048576).toFixed(1)} MB`;
const fmtMs = (v) => v < 1000 ? `${Math.round(v)} ms` : `${(v / 1000).toFixed(1)} s`;
const say = (el, text, kind = '') => { el.textContent = text; el.className = `msg ${kind}`; };
const busy = async (btn, label, fn) => {
  const old = btn.textContent; btn.disabled = true; btn.textContent = label;
  try { return await fn(); } finally { btn.disabled = false; btn.textContent = old; }
};
const nextFrame = () => new Promise((r) => requestAnimationFrame(() => setTimeout(r, 0)));
function facts(el, rows) {
  el.innerHTML = '';
  for (const [k, v] of rows) {
    const dt = document.createElement('dt'); dt.textContent = k;
    const dd = document.createElement('dd'); dd.textContent = v;
    el.append(dt, dd);
  }
}
function maxFileBytes() {
  let n = Math.floor(MAX_SIDE / CELL_PX) - 2 - 2 * FORMAT.quiet;
  if (n % 2 === 0) n--;
  return gridLayout(n).capacity - FORMAT.headerLen - 16 - 2 - 60;
}
function safeName(s) {
  const base = (s || 'secret').trim().replace(/\.png$/i, '').replace(/\.glyph$/i, '').replace(/[^\w.-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 80);
  return `${base || 'secret'}.glyph.png`;
}

async function rgbaToPng(img) {
  const c = document.createElement('canvas'); c.width = img.width; c.height = img.height;
  c.getContext('2d').putImageData(new ImageData(img.rgba, img.width, img.height), 0, 0);
  return new Promise((res, rej) => c.toBlob((b) => b ? res(b) : rej(new Error('PNG encoder failed')), 'image/png'));
}
async function blobToRgba(blob) {
  const bmp = await createImageBitmap(blob, { colorSpaceConversion: 'none', premultiplyAlpha: 'none' });
  const c = document.createElement('canvas'); c.width = bmp.width; c.height = bmp.height;
  const ctx = c.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(bmp, 0, 0);
  const d = ctx.getImageData(0, 0, bmp.width, bmp.height);
  bmp.close?.();
  return { rgba: d.data, width: d.width, height: d.height };
}
function saveBlob(blob, name) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = name;
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 30000);
}

/* ── Tabs ── */
function show(tab) {
  for (const t of ['seal', 'open']) {
    $(`#tab-${t}`).setAttribute('aria-selected', String(t === tab));
    $(`#pane-${t}`).hidden = t !== tab;
  }
  if (tab === 'open') refreshList();
}
$('#tab-seal').onclick = () => show('seal');
$('#tab-open').onclick = () => show('open');

/* ── Seal ── */
let sealed = null; // { blob, name }
const srcMode = () => document.querySelector('input[name=src]:checked').value;
document.querySelectorAll('input[name=src]').forEach((r) => r.addEventListener('change', () => {
  $('#src-text').hidden = srcMode() !== 'text';
  $('#src-file').hidden = srcMode() !== 'file';
}));
$('#limit').textContent = `up to ${fmtBytes(maxFileBytes())}`;
$('#file').addEventListener('change', () => {
  const f = $('#file').files[0];
  if (f && !$('#gname').dataset.touched) $('#gname').value = f.name.replace(/\.[^.]+$/, '');
});
$('#gname').addEventListener('input', () => { $('#gname').dataset.touched = '1'; });

$('#seal').onclick = () => busy($('#seal'), 'Sealing…', async () => {
  const msg = $('#seal-msg');
  say($('#attach-msg'), '');
  const pw = $('#pw1').value;
  if (pw.length < MIN_PW) return say(msg, `Use a password of at least ${MIN_PW} characters.`, 'err');
  if (pw !== $('#pw2').value) return say(msg, 'The two passwords differ.', 'err');
  let name; let bytes;
  if (srcMode() === 'text') {
    const t = $('#secret').value;
    if (!t.trim()) return say(msg, 'Type the secret first.', 'err');
    name = 'secret.txt'; bytes = enc.encode(t);
  } else {
    const f = $('#file').files[0];
    if (!f) return say(msg, 'Choose a file first.', 'err');
    name = f.name; bytes = new Uint8Array(await f.arrayBuffer());
  }
  if (bytes.length > maxFileBytes()) return say(msg, `This is ${fmtBytes(bytes.length)}; one glyph holds up to ${fmtBytes(maxFileBytes())}.`, 'err');
  say(msg, 'Deriving the key (600,000 rounds) and drawing…');
  await nextFrame();
  const t0 = performance.now();
  const img = await encodeToGlyph({ name, bytes, password: pw, cellPx: CELL_PX });
  const blob = await rgbaToPng(img);
  const took = performance.now() - t0;
  const cv = $('#seal-canvas'); cv.width = img.width; cv.height = img.height;
  cv.getContext('2d').putImageData(new ImageData(img.rgba, img.width, img.height), 0, 0);
  sealed = { blob, name: safeName($('#gname').value) };
  facts($('#seal-facts'), [
    ['Sealed', `${srcMode() === 'text' ? 'text' : name}, ${fmtBytes(bytes.length)}`],
    ['Picture', `${sealed.name}, ${img.width}×${img.height} px, ${fmtBytes(blob.size)}`],
    ['Grid', `${img.layout.n}×${img.layout.n} cells, ${img.layout.blocks} Reed–Solomon block${img.layout.blocks === 1 ? '' : 's'}`],
    ['Repairs', `up to 16 damaged bytes in each block`],
    ['Time', fmtMs(took)],
  ]);
  $('#seal-out').hidden = false;
  $('#pw1').value = ''; $('#pw2').value = '';
  if (srcMode() === 'text') $('#secret').value = '';
  say(msg, 'Sealed. The secret and the password were cleared from the form.', 'ok');
});

$('#download').onclick = () => { if (sealed) saveBlob(sealed.blob, sealed.name); };
$('#attach').onclick = () => busy($('#attach'), 'Attaching…', async () => {
  if (!sealed) return;
  const msg = $('#attach-msg');
  try {
    const r = await host.upload(sealed.name, sealed.blob);
    say(msg, `Attached as ${r.name}. Share the password another way, for example out loud.`, 'ok');
    // The attachments search can lag a few seconds behind the upload, so keep the new one in view.
    justAttached = { id: r.id, name: r.name, size: sealed.blob.size, type: 'image/png' };
    listCache = null;
  } catch (e) {
    say(msg, `Could not attach: ${e.message}`, 'err');
  }
});

/* ── Open ── */
let listCache = null; let chosen = null; let opened = null; let justAttached = null;
async function refreshList() {
  const ul = $('#list');
  try {
    if (!listCache) {
      ul.innerHTML = '<li class="muted">Loading attachments…</li>';
      listCache = await host.list();
      if (justAttached && !listCache.some((a) => a.id === justAttached.id || a.name === justAttached.name)) listCache.unshift(justAttached);
    }
  } catch (e) {
    ul.innerHTML = ''; const li = document.createElement('li'); li.className = 'muted';
    li.textContent = `Could not read attachments: ${e.message}`; ul.append(li); return;
  }
  const items = listCache.filter((a) => /\.glyph\.png$/i.test(a.name) || /png/i.test(a.type));
  items.sort((a, b) => Number(/\.glyph\.png$/i.test(b.name)) - Number(/\.glyph\.png$/i.test(a.name)));
  const glyphs = items.filter((a) => /\.glyph\.png$/i.test(a.name)).length;
  $('#count').hidden = !glyphs; $('#count').textContent = String(glyphs);
  ul.innerHTML = '';
  if (!items.length) {
    const li = document.createElement('li'); li.className = 'muted';
    li.textContent = `No PNG attachments on this ${host.label} yet. Seal one on the first tab.`;
    ul.append(li); return;
  }
  for (const a of items) {
    const li = document.createElement('li');
    const nm = document.createElement('span'); nm.className = 'nm'; nm.textContent = a.name;
    const right = document.createElement('span'); right.className = 'btns'; right.style.margin = '0';
    const sz = document.createElement('span'); sz.className = 'sz'; sz.textContent = a.size ? fmtBytes(a.size) : '';
    const b = document.createElement('button'); b.textContent = 'Select';
    b.onclick = () => choose({ kind: 'att', att: a, label: a.name }, li);
    right.append(sz, b); li.append(nm, right); ul.append(li);
  }
}
async function choose(c, li) {
  chosen = c;
  document.querySelectorAll('#list li').forEach((x) => x.classList.toggle('sel', x === li));
  $('#chosen').textContent = c.label;
  $('#chosen-hint').textContent = c.kind === 'att' ? `This picture is all Atlassian stores on this ${host.label}.` : 'A copy from your computer: PNG, or a JPEG that was re-saved on the way.';
  $('#open-form').hidden = false;
  $('#open-out').hidden = true;
  say($('#open-msg'), '');
  $('#pw3').focus();
  const cv = $('#open-canvas');
  try {
    if (!c.blob) c.blob = c.kind === 'att' ? await host.download(c.att) : c.file;
    if (chosen !== c) return;
    const img = await blobToRgba(c.blob);
    cv.width = img.width; cv.height = img.height;
    cv.getContext('2d').putImageData(new ImageData(img.rgba, img.width, img.height), 0, 0);
  } catch (e) {
    if (chosen === c) say($('#open-msg'), `Could not load the picture: ${e.message}`, 'err');
  }
}
$('#pick').addEventListener('change', () => {
  const f = $('#pick').files[0];
  if (f) choose({ kind: 'local', file: f, label: `${f.name} (from your computer)` }, null);
});
$('#pw3').addEventListener('keydown', (e) => { if (e.key === 'Enter') $('#open').click(); });

$('#open').onclick = () => busy($('#open'), 'Opening…', async () => {
  const msg = $('#open-msg');
  if (!chosen) return;
  const pw = $('#pw3').value;
  if (!pw) return say(msg, 'Type the password.', 'err');
  say(msg, 'Reading the picture and deriving the key…');
  await nextFrame();
  try {
    const t0 = performance.now();
    const blob = chosen.blob || (chosen.blob = chosen.kind === 'att' ? await host.download(chosen.att) : chosen.file);
    const img = await blobToRgba(blob);
    let res;
    try {
      res = await decodeFromGlyph({ ...img, password: pw });
    } catch (e) {
      if (e.code === 'BAD_PASSWORD') throw new Error('Wrong password, or the picture was changed.');
      throw new Error(`This does not read as a glyph (${e.message}).`);
    }
    const took = performance.now() - t0;
    $('#pw3').value = '';
    opened = { name: res.name || 'file.bin', bytes: res.bytes };
    let text = null;
    if (/\.txt$/i.test(opened.name)) { try { text = dec.decode(opened.bytes); } catch { text = null; } }
    facts($('#open-facts'), [
      ['Content', `${opened.name}, ${fmtBytes(opened.bytes.length)}`],
      ['Repaired', `${res.fixed} byte${res.fixed === 1 ? '' : 's'}`],
      ['Time', fmtMs(took)],
    ]);
    $('#open-text').hidden = text === null;
    $('#open-file').hidden = text !== null;
    if (text !== null) $('#plain').value = text;
    $('#open-out').hidden = false;
    say(msg, 'Opened in this browser tab only. Nothing was sent back to Atlassian.', 'ok');
  } catch (e) {
    $('#open-out').hidden = true;
    say(msg, e.message, 'err');
  }
});
$('#copy').onclick = async () => {
  try { await navigator.clipboard.writeText($('#plain').value); say($('#open-msg'), 'Copied.', 'ok'); }
  catch { $('#plain').select(); say($('#open-msg'), 'Press Ctrl+C to copy the selected text.'); }
};
const forget = () => { opened = null; $('#plain').value = ''; $('#open-out').hidden = true; say($('#open-msg'), 'Cleared.'); };
$('#hide').onclick = forget; $('#hide2').onclick = forget;
$('#save').onclick = () => { if (opened) saveBlob(new Blob([opened.bytes]), opened.name); };

/* ── Start ── */
let host;
try {
  const c = await connect();
  host = c.host;
  $('#where').textContent = `Pictures are attached ${c.where}.`;
  $('#attach').textContent = `Attach to this ${host.label === 'preview' ? 'page' : host.label}`;
  refreshList();
} catch (e) {
  say($('#seal-msg'), e.message, 'err');
}
$('#app').setAttribute('aria-busy', 'false');
