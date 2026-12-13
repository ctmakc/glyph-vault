// Local UI test of the built Custom UI outside Atlassian (in-memory attachments):
// seal text -> attach -> open with the right password -> wrong password rejected -> file round trip.
// Usage: npm run build && node test/ui.mjs [shotsDir]
import { createServer } from 'node:http';
import { readFile, mkdir } from 'node:fs/promises';
import { join, dirname, extname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
let chromium;
try { ({ chromium } = require('playwright')); } catch { ({ chromium } = require(join(process.execPath, '../../lib/node_modules/playwright'))); }

const root = join(dirname(fileURLToPath(import.meta.url)), '..', 'static/vault/build');
const shots = process.argv[2];
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml' };
const server = createServer(async (req, res) => {
  try {
    const p = join(root, new URL(req.url, 'http://x').pathname.replace(/^\/$/, '/index.html'));
    res.writeHead(200, { 'content-type': types[extname(p)] || 'application/octet-stream' });
    res.end(await readFile(p));
  } catch { res.writeHead(404); res.end(); }
}).listen(0);
const url = `http://127.0.0.1:${server.address().port}/`;

let failed = 0;
const check = (ok, what) => { console.log(`${ok ? 'PASS' : 'FAIL'} ${what}`); if (!ok) failed++; };

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 900, height: 900 } });
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
await page.goto(url);
await page.waitForSelector('#app[aria-busy=false]');

const secret = 'AKIA-demo-key-1234567890\nrecovery: alpha bravo charlie\nпароль: клинопись';
await page.fill('#secret', secret);
await page.fill('#pw1', 'correct horse battery');
await page.fill('#pw2', 'correct horse');
await page.click('#seal');
await page.waitForFunction(() => document.querySelector('#seal-msg').textContent.length > 0);
check(/differ/.test(await page.textContent('#seal-msg')), 'mismatched passwords are refused');

await page.fill('#pw2', 'correct horse battery');
await page.fill('#gname', 'prod db password');
await page.click('#seal');
await page.waitForSelector('#seal-out:not([hidden])', { timeout: 60000 });
check(await page.inputValue('#pw1') === '' && await page.inputValue('#secret') === '', 'form cleared after sealing');
if (shots) { await mkdir(shots, { recursive: true }); await page.screenshot({ path: join(shots, 'local-sealed.png'), fullPage: true }); }
await page.click('#attach');
await page.waitForFunction(() => /Attached/.test(document.querySelector('#attach-msg').textContent));
check(/prod-db-password\.glyph\.png/.test(await page.textContent('#attach-msg')), 'attached with a safe .glyph.png name');

await page.click('#tab-open');
await page.waitForSelector('#list li button');
await page.click('#list li button');
await page.fill('#pw3', 'wrong password');
await page.click('#open');
await page.waitForFunction(() => document.querySelector('#open-msg').className.includes('err'), null, { timeout: 60000 });
check(/Wrong password/.test(await page.textContent('#open-msg')), 'wrong password rejected');

await page.fill('#pw3', 'correct horse battery');
await page.click('#open');
await page.waitForSelector('#open-text:not([hidden])', { timeout: 60000 });
check(await page.inputValue('#plain') === secret, 'secret text round-trips byte for byte');
if (shots) await page.screenshot({ path: join(shots, 'local-opened.png'), fullPage: true });

// Robustness: the same glyph re-encoded as JPEG quality 92 in the browser, opened from the computer
const jpeg = Buffer.from(await page.evaluate(() => new Promise((res) => document.querySelector('#seal-canvas')
  .toBlob(async (b) => res([...new Uint8Array(await b.arrayBuffer())]), 'image/jpeg', 0.92))));
await page.setInputFiles('#pick', { name: 'forwarded.jpg', mimeType: 'image/jpeg', buffer: jpeg });
await page.fill('#pw3', 'correct horse battery');
await page.click('#open');
await page.waitForFunction(() => !document.querySelector('#open-out').hidden || document.querySelector('#open-msg').className.includes('err'), null, { timeout: 60000 });
const facts = (await page.textContent('#open-facts')).replace(/\s+/g, ' ');
check(await page.inputValue('#plain') === secret, `JPEG 92 copy opens (${facts.match(/Repaired\s*\d+ bytes?/)?.[0] || facts})`);

// File mode: a small binary file
await page.click('#tab-seal');
await page.check('input[name=src][value=file]');
const bin = Buffer.alloc(3000); for (let i = 0; i < bin.length; i++) bin[i] = (i * 73 + 11) & 255;
await page.setInputFiles('#file', { name: 'keys.bin', mimeType: 'application/octet-stream', buffer: bin });
await page.fill('#gname', 'keys');
await page.fill('#pw1', 'another long password');
await page.fill('#pw2', 'another long password');
await page.click('#seal');
await page.waitForFunction(() => !document.querySelector('#seal').disabled && !/Deriving/.test(document.querySelector('#seal-msg').textContent), null, { timeout: 60000 });
console.log('  seal msg:', await page.textContent('#seal-msg'));
await page.click('#attach');
await page.waitForFunction(() => /Attached as keys/.test(document.querySelector('#attach-msg').textContent));
await page.click('#tab-open');
await page.waitForFunction(() => document.querySelectorAll('#list li button').length === 2);
await page.click('#list li:nth-child(2) button');
await page.fill('#pw3', 'another long password');
await page.click('#open');
await page.waitForSelector('#open-file:not([hidden])', { timeout: 60000 });
const [dl] = await Promise.all([page.waitForEvent('download'), page.click('#save')]);
const got = await readFile(await dl.path());
check(dl.suggestedFilename() === 'keys.bin' && Buffer.compare(got, bin) === 0, 'binary file round-trips and saves under its name');

check(errors.length === 0, `no console errors${errors.length ? `: ${errors.join(' | ')}` : ''}`);
await browser.close();
server.close();
console.log(failed ? `${failed} FAILED` : 'ALL PASS');
process.exit(failed ? 1 : 0);
