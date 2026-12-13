// Автотест: 20 случайных файлов 1 Б … 100 КБ → PNG → обратно, сравнение sha256; неверный пароль обязан отказать.
// Плюс проверки устойчивости: порча пятна картинки, масштаб ×1.5 и ×0.75 (билинейно).
import { createHash, randomBytes, randomInt } from 'node:crypto';
import { writeFileSync, readFileSync, mkdirSync } from 'node:fs';
import { PNG } from 'pngjs';
import { encodeToGlyph, decodeFromGlyph } from '../site/codec.js';

const OUT = process.env.OUT || new URL('./out/', import.meta.url).pathname;
mkdirSync(OUT, { recursive: true });
const sha = (b) => createHash('sha256').update(b).digest('hex');
const ITER = Number(process.env.ITER || 600000);

function toPng({ rgba, width, height }) {
  const png = new PNG({ width, height }); png.data = Buffer.from(rgba.buffer, rgba.byteOffset, rgba.byteLength);
  return PNG.sync.write(png);
}
function fromPng(buf) { const p = PNG.sync.read(buf); return { rgba: new Uint8ClampedArray(p.data), width: p.width, height: p.height }; }

function bilinear(img, k) {
  const W = Math.round(img.width * k); const H = Math.round(img.height * k);
  const out = new Uint8ClampedArray(W * H * 4);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const sx = Math.min(img.width - 1.001, Math.max(0, (x + 0.5) / k - 0.5)); const sy = Math.min(img.height - 1.001, Math.max(0, (y + 0.5) / k - 0.5));
    const x0 = Math.floor(sx); const y0 = Math.floor(sy); const fx = sx - x0; const fy = sy - y0;
    for (let c = 0; c < 4; c++) {
      const g = (xx, yy) => img.rgba[(yy * img.width + xx) * 4 + c];
      out[(y * W + x) * 4 + c] = g(x0, y0) * (1 - fx) * (1 - fy) + g(x0 + 1, y0) * fx * (1 - fy) + g(x0, y0 + 1) * (1 - fx) * fy + g(x0 + 1, y0 + 1) * fx * fy;
    }
  }
  return { rgba: out, width: W, height: H };
}

function sizes() {
  const s = [1, 102400];
  while (s.length < 20) s.push(Math.round(Math.exp(Math.random() * Math.log(102400))));
  return s.sort((a, b) => a - b);
}

const log = [];
const say = (m) => { console.log(m); log.push(m); };
let ok = 0; let fail = 0;
say(`Глиф-сейф, автотест ${new Date().toISOString()} · PBKDF2 ${ITER} итераций · node ${process.version}`);
for (const [i, size] of sizes().entries()) {
  const textual = i % 4 === 1;
  const bytes = textual ? Buffer.from('Клинопись. '.repeat(Math.ceil(size / 21))).subarray(0, size) : randomBytes(size);
  const password = randomBytes(9).toString('base64');
  const cellPx = [4, 6, 6, 10][i % 4];
  const name = `file-${i + 1}.${textual ? 'txt' : 'bin'}`;
  try {
    const t0 = performance.now();
    const img = await encodeToGlyph({ name, bytes, password, cellPx, iterations: ITER });
    const png = toPng(img);
    const tEnc = performance.now() - t0;
    writeFileSync(`${OUT}/${name}.png`, png);
    const t1 = performance.now();
    const back = await decodeFromGlyph({ ...fromPng(readFileSync(`${OUT}/${name}.png`)), password });
    const tDec = performance.now() - t1;
    const same = sha(back.bytes) === sha(bytes) && back.name === name;
    let wrongRefused = false;
    try { await decodeFromGlyph({ ...fromPng(png), password: password + 'x' }); } catch (e) { wrongRefused = e.code === 'BAD_PASSWORD'; }
    const pass = same && wrongRefused;
    pass ? ok++ : fail++;
    say(`${pass ? 'OK  ' : 'FAIL'} #${String(i + 1).padStart(2)} ${String(size).padStart(6)} Б ${textual ? 'текст' : 'шум  '} клетка ${String(cellPx).padStart(2)} px сетка ${img.layout.n}×${img.layout.n} PNG ${img.width}px ${png.length} Б · sha256 ${same ? 'совпал' : 'НЕ совпал'} · чужой пароль ${wrongRefused ? 'отказ' : 'НЕ отказ'} · кодирование ${tEnc.toFixed(0)} мс (ключ ${img.timings.kdf.toFixed(0)}) · раскодирование ${tDec.toFixed(0)} мс (ключ ${back.timings.kdf.toFixed(0)})`);
  } catch (e) { fail++; say(`FAIL #${i + 1} ${size} Б: ${e.stack}`); }
}
say(`ИТОГ: ${ok}/${ok + fail} байт в байт, неверный пароль отклонён`);

// Устойчивость
const rob = [];
{
  const bytes = randomBytes(8000); const password = 'тест-пароль';
  const img = await encodeToGlyph({ name: 'r.bin', bytes, password, cellPx: 10, iterations: ITER });
  const cases = [];
  // 1) клякса: квадрат 6×6 клеток закрашен бумагой посреди картинки
  {
    const d = { ...img, rgba: img.rgba.slice() }; const c = 10; const cx = Math.floor(img.width / 2); const cy = Math.floor(img.height / 2);
    for (let y = cy; y < cy + 6 * c; y++) for (let x = cx; x < cx + 6 * c; x++) { const p = (y * img.width + x) * 4; d.rgba[p] = 242; d.rgba[p + 1] = 244; d.rgba[p + 2] = 245; }
    cases.push(['клякса 6×6 клеток', d]);
  }
  // 2) 2% случайных клеток испорчены
  {
    const d = { ...img, rgba: img.rgba.slice() }; const c = 10; const cells = img.width / c; let hit = 0;
    for (let k = 0; k < cells * cells * 0.01; k++) {
      const gx = 3 + randomInt(cells - 6); const gy = 4 + randomInt(cells - 7); const col = [randomInt(256), randomInt(256), randomInt(256)];
      for (let y = gy * c; y < gy * c + c; y++) for (let x = gx * c; x < gx * c + c; x++) { const p = (y * img.width + x) * 4; d.rgba[p] = col[0]; d.rgba[p + 1] = col[1]; d.rgba[p + 2] = col[2]; }
      hit++;
    }
    cases.push([`${hit} случайных клеток (1%) залиты случайным цветом`, d]);
  }
  cases.push(['увеличение ×1.5, билинейно', bilinear(img, 1.5)]);
  cases.push(['уменьшение ×0.75, билинейно', bilinear(img, 0.75)]);
  for (const [label, d] of cases) {
    try {
      const back = await decodeFromGlyph({ ...fromPng(toPng(d)), password });
      const same = sha(back.bytes) === sha(bytes);
      rob.push(`${same ? 'OK  ' : 'FAIL'} ${label}: исправлено ${back.fixed} байт`);
    } catch (e) { rob.push(`FAIL ${label}: ${e.message}`); }
  }
}
say('Устойчивость (8 000 Б, клетка 10 px):'); rob.forEach((r) => say('  ' + r));
writeFileSync(`${OUT}/../roundtrip.log`, log.join('\n') + '\n');
process.exit(fail ? 1 : 0);
