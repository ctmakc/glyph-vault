// Card glyph: a real glyph (6 px cells) of a short text, written with the same codec, for the title and closing cards.
import { encodeToGlyph } from '../../site/codec.js';
import { createRequire } from 'node:module';
import { writeFileSync } from 'node:fs';
const require = createRequire(import.meta.url);
const { PNG } = require(process.env.PNGJS || 'pngjs');
const img = await encodeToGlyph({ name: 'hello.txt', bytes: new TextEncoder().encode('Glyph Vault for Confluence and Jira. Sealed in the browser, stored as a picture.'), password: 'codegeist 2026', cellPx: 12 });
const png = new PNG({ width: img.width, height: img.height }); png.data = Buffer.from(img.rgba);
writeFileSync(new URL('./out/assets/card-glyph.png', import.meta.url), PNG.sync.write(png));
console.log(img.width, img.height);
