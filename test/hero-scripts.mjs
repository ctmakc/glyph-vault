// Табличка для первого экрана /scripts: надпись Ур-Наммы (кирпич BM 114242) в Юникоде под паролем «табличка».
import { writeFileSync } from 'node:fs';
import { PNG } from 'pngjs';
import { encodeToGlyph, decodeFromGlyph } from '../site/codec.js';
import { SCRIPTS } from '../site/scripts-data.js';
const s = SCRIPTS.sumer; const bytes = new TextEncoder().encode(s.text);
const img = await encodeToGlyph({ name: s.file, bytes, password: 'табличка', cellPx: 12 });
const png = new PNG({ width: img.width, height: img.height }); png.data = Buffer.from(img.rgba.buffer);
writeFileSync('site/scripts-tablet.png', PNG.sync.write(png));
const back = await decodeFromGlyph({ ...img, password: 'табличка' });
const same = back.bytes.length === bytes.length && back.bytes.every((b, i) => b === bytes[i]);
console.log(img.width, img.layout.n, bytes.length, same);
