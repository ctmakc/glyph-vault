// Табличка для первого экрана: настоящий сейф с текстом под паролем «клинопись».
import { writeFileSync } from 'node:fs';
import { PNG } from 'pngjs';
import { encodeToGlyph, decodeFromGlyph } from '../site/codec.js';
const text = 'Вы раскрыли табличку. Этот текст был зашифрован AES-256-GCM и записан клиньями четырёх цветов. Пароль подошёл, значит, всё работает.';
const img = await encodeToGlyph({ name: 'tablichka.txt', bytes: new TextEncoder().encode(text), password: 'клинопись', cellPx: 12 });
const png = new PNG({ width: img.width, height: img.height }); png.data = Buffer.from(img.rgba.buffer);
writeFileSync('site/tablichka.png', PNG.sync.write(png));
const back = await decodeFromGlyph({ ...img, password: 'клинопись' });
console.log(img.width, img.layout.n, new TextDecoder().decode(back.bytes) === text);
