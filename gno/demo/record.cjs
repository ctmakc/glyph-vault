// Records the demo video: glyph.mmix.biz → fingerprint → SealHash on a Gno chain → gnoweb pages → tamper check → tests.
// Everything on screen is produced live by this run: the tablet, the transactions, the pages, the test output.
//
//   GNOWEB=http://127.0.0.1:8898 RPC=127.0.0.1:26667 CHAIN=dev NET_LABEL="local gnodev chain" \
//   KEYHOME=… KEYPASS_FILE=… KEY=glyph BOBHOME=… BOBPASS=… BOB=bob GNOROOT=… \
//   node gno/demo/record.cjs <out-dir>
const { chromium } = require('playwright');
const { spawnSync } = require('child_process');
const fs = require('fs'); const path = require('path'); const crypto = require('crypto');

const OUT = path.resolve(process.argv[2] || 'demo-out'); fs.mkdirSync(OUT, { recursive: true });
const SITE = process.env.SITE || 'https://glyph.mmix.biz/';
const WEB = process.env.GNOWEB; const RPC = process.env.RPC; const CHAIN = process.env.CHAIN;
const NET = process.env.NET_LABEL || CHAIN;
const PKG = 'gno.land/r/g1wf4lxcp0m69z2rqssqac09qkujypt02efwjem7/glyphvault';
const RURL = WEB + '/r/' + PKG.slice('gno.land/r/'.length);
const REPO = path.resolve(__dirname, '..', '..');
const sha = (b) => crypto.createHash('sha256').update(b).digest('hex');
const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

function run(cmd, args, input, opts = {}) {
  const r = spawnSync(cmd, args, { input, encoding: 'utf8', ...opts });
  return (r.stdout || '') + (r.stderr || '');
}
function call(home, passInput, key, args) {
  return run('gnokey', ['maketx', 'call', '-home', home, '-insecure-password-stdin', '-pkgpath', PKG, ...args,
    '-gas-fee', '10000ugnot', '-gas-wanted', '10000000', '-chainid', CHAIN, '-remote', RPC, key], passInput);
}
// Show only what a person would read: the OK block or the panic line, never a Go stack.
function tidy(out) {
  const lines = out.split('\n');
  const panic = lines.find((l) => /already sealed|panic|Error:/.test(l) && !/goroutine|\.go:/.test(l));
  if (!/OK!/.test(out) && panic) return panic.trim().slice(0, 160);
  return lines.filter((l) => /^(OK!|GAS USED|HEIGHT|TX HASH|EVENTS|\(\d)/.test(l.trim())).join('\n');
}

const CAP_CSS = `#demo-cap{position:fixed;left:0;right:0;bottom:0;z-index:99999;background:rgba(24,26,33,.92);color:#F2F4F5;
font:500 22px/1.35 system-ui,sans-serif;padding:14px 28px 16px;border-top:3px solid #1C5CD6}#demo-cap small{display:block;font-size:15px;opacity:.75;margin-top:2px}`;
async function caption(page, text, sub = '') {
  await page.evaluate(([css, t, s]) => {
    let st = document.getElementById('demo-cap-css'); if (!st) { st = document.createElement('style'); st.id = 'demo-cap-css'; st.textContent = css; document.head.appendChild(st); }
    let c = document.getElementById('demo-cap'); if (!c) { c = document.createElement('div'); c.id = 'demo-cap'; document.body.appendChild(c); }
    c.innerHTML = t + (s ? `<small>${s}</small>` : '');
  }, [CAP_CSS, text, sub]);
}
function card(title, lines) {
  return `<!doctype html><meta charset="utf-8"><style>body{margin:0;height:100vh;display:grid;place-content:center;background:#E4E7EA;color:#181A21;font-family:system-ui,sans-serif}
h1{font-size:54px;margin:0 0 18px;letter-spacing:-.5px}p{font-size:24px;margin:6px 0;color:#3b4049}code{font-family:ui-monospace,monospace;font-size:19px;background:#F2F4F5;padding:2px 6px}
.k{display:flex;gap:10px;margin-bottom:26px}.k i{width:26px;height:26px;display:block}</style><div style="padding:0 90px">
<div class="k"><i style="background:#D63422"></i><i style="background:#1C5CD6"></i><i style="background:#109660"></i><i style="background:#181A21"></i></div>
<h1>${title}</h1>${lines.map((l) => `<p>${l}</p>`).join('')}</div>`;
}
function term(blocks) {
  return `<!doctype html><meta charset="utf-8"><style>body{margin:0;background:#181A21;color:#E4E7EA;font:17px/1.5 ui-monospace,"Fira Code",monospace;padding:34px 44px 120px}
.c{color:#7FB0FF}.o{white-space:pre-wrap;color:#CFD3D8;margin:4px 0 18px}.ok{color:#3FD28F}.bad{color:#FF7A6B}</style>
${blocks.map(([c, o]) => `<div class="c">$ ${esc(c)}</div><div class="o">${o}</div>`).join('')}`;
}
const colour = (s) => esc(s).replace(/(OK!|--- PASS[^\n]*|ok\s+\.[^\n]*)/g, '<span class="ok">$1</span>').replace(/([^\n]*already sealed[^\n]*)/g, '<span class="bad">$1</span>');

(async () => {
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 }, recordVideo: { dir: OUT, size: { width: 1280, height: 720 } }, acceptDownloads: true, bypassCSP: true });
  const page = await ctx.newPage();
  const pause = (ms) => page.waitForTimeout(ms);
  const show = async (html, file) => { const f = path.join(OUT, file); fs.writeFileSync(f, html); await page.goto('file://' + f); };

  // 1. Title
  await show(card('Glyph Vault ledger', ['Clay tablets carried their own date.', 'Glyph Vault makes the tablet; a Gno realm keeps the date.',
    `<code>${PKG}</code>`]), 's1.html');
  await pause(5000);

  // 2. The site
  await page.goto(SITE, { waitUntil: 'domcontentloaded' }); await pause(2500);
  await caption(page, 'glyph.mmix.biz: a file + a password → an encrypted PNG of coloured triangles', 'PBKDF2 600k · AES-256-GCM · Reed–Solomon · all in the browser (the page is in Russian)');
  await pause(5000);

  // 3. Make a tablet
  await page.locator('#seal').scrollIntoViewIfNeeded(); await pause(800);
  await page.evaluate(() => document.querySelector('#seal').scrollIntoView({ block: 'start' }));
  await page.click('.seg button:nth-child(2)').catch(() => {});
  await caption(page, 'Seal a short text with a password', 'Text → «Запечатать» (seal)');
  await page.type('#sealText', 'Lease agreement, revision 3. Signed copy, 13 Dec 2026.', { delay: 35 });
  await page.type('#sealPass', 'tavern-demo', { delay: 60 });
  await pause(600);
  await page.click('#sealBtn');
  await page.waitForSelector('#sealResult:not([hidden])', { timeout: 60000 });
  await page.locator('#sealResult .result-img').scrollIntoViewIfNeeded(); await pause(1500);
  await caption(page, 'The tablet: the text is inside, encrypted', 'Only the password opens it');
  await pause(3500);
  const [dl] = await Promise.all([page.waitForEvent('download'), page.click('#sealDl')]);
  const png = path.join(OUT, 'tablet.png'); await dl.saveAs(png);
  const h = sha(fs.readFileSync(png));
  if ((await page.textContent('#sealHash')).trim() !== h) throw new Error('page fingerprint differs from the downloaded PNG');
  await page.evaluate(() => document.querySelector('#sealLedger').scrollIntoView({ block: 'center' })); await pause(1200);
  await caption(page, 'Under the tablet: its SHA-256 and two links to the Gno.land ledger', 'Only this fingerprint ever goes on chain: no file, no password, no image');
  await pause(5500);

  // 4. gnoweb help page with the hash filled in
  await page.goto(`${RURL}$help&func=SealHash&hash=${h}`, { waitUntil: 'domcontentloaded' }); await pause(1500);
  await caption(page, 'The “seal” link opens SealHash on gnoweb with the fingerprint filled in', `Sign with a wallet or copy the gnokey command · this recording: ${NET}`);
  await pause(6000);

  // 5. Real transaction
  const pass = fs.readFileSync(process.env.KEYPASS_FILE, 'utf8');
  const tx = call(process.env.KEYHOME, pass, process.env.KEY, ['-func', 'SealHash', '-args', h, '-args', 'Lease agreement, rev. 3']);
  const verify = run('gnokey', ['query', 'vm/qeval', '-remote', RPC, '-data', `${PKG}.Verify("${h}")`]);
  await show(term([[`gnokey maketx call -pkgpath ${PKG} -func SealHash -args ${h.slice(0, 16)}… -args "Lease agreement, rev. 3" … glyph`, colour(tidy(tx))],
    [`gnokey query vm/qeval -data '…glyphvault.Verify("${h.slice(0, 16)}…")'`, colour(verify.replace(/^height: \d+\n/, ''))]]), 's5.html');
  await caption(page, 'Seal it: one transaction, SealHash(fingerprint, note)', 'Verify returns: sealed, sealer, block height, block time, note');
  await pause(7000);

  // 6. Ledger home
  await page.goto(RURL, { waitUntil: 'domcontentloaded' }); await pause(1200);
  await caption(page, 'The realm renders its own page: what it is, how to seal, latest seals', 'Render() in Gno, served by gnoweb');
  await pause(4000);
  await page.mouse.wheel(0, 600); await pause(3000);

  // 7. The tablet's page
  await page.goto(`${RURL}:seal/${h}`, { waitUntil: 'domcontentloaded' }); await pause(1200);
  await caption(page, 'Anyone with the PNG can check it: sealed, at which block, by whom', `:seal/${h.slice(0, 16)}…`);
  await pause(6000);

  // 8. Tamper: one pixel
  const tampered = path.join(OUT, 'tablet-1px.png');
  const py = `import sys,zlib\nfrom PIL import Image\nim=Image.open(sys.argv[1]).convert('RGBA');p=im.load();r,g,b,a=p[5,5];p[5,5]=(255-r,g,b,a);im.save(sys.argv[2])`;
  run('python3', ['-c', py, png, tampered]);
  const h2 = sha(fs.readFileSync(tampered));
  await show(term([['sha256sum tablet.png', `${h}  tablet.png`], ['python3 flip_one_pixel.py tablet.png tablet-1px.png', ''],
    ['sha256sum tablet-1px.png', `${h2}  tablet-1px.png`]]), 's8.html');
  await caption(page, 'Change one pixel of the PNG → a different fingerprint', '');
  await pause(5000);
  await page.goto(`${RURL}:seal/${h2}`, { waitUntil: 'domcontentloaded' }); await pause(1200);
  await caption(page, '…and the ledger says: not sealed', 'The edited tablet cannot borrow the original date');
  await pause(5000);

  // 9. First seal wins
  const bob = call(process.env.BOBHOME, `${process.env.BOBPASS}\n`, process.env.BOB, ['-func', 'SealHash', '-args', h, '-args', 'mine now']);
  await show(term([[`gnokey maketx call … -func SealHash -args ${h.slice(0, 16)}… -args "mine now" bob`, colour(tidy(bob))]]), 's9.html');
  await caption(page, 'Someone else tries to seal the same tablet later', 'Refused: the first seal wins, so the earliest block stays the proof');
  await pause(6000);

  // 10. Tests
  const tests = run('gno', ['test', '-v', '.'], '', { cwd: path.join(REPO, 'gno', 'glyphvault'), env: process.env });
  await show(term([['gno test -v ./gno/glyphvault', colour(tests.split('\n').filter((l) => /RUN|PASS|FAIL|^ok/.test(l)).join('\n'))]]), 's10.html');
  await caption(page, 'gno test: validation, seal and verify, first seal wins, escaping, paging', '');
  await pause(6000);

  // 11. End card
  await show(card('Glyph Vault ledger', [`<code>${PKG}</code>`, 'Testnet onyx-1: deployed, passed GPAS', 'Code: github.com/ctmakc/glyph-vault (Apache-2.0)', 'Try it: glyph.mmix.biz']), 's11.html');
  await pause(5000);

  const vid = await page.video().path();
  await ctx.close(); await browser.close();
  fs.renameSync(vid, path.join(OUT, 'demo.webm'));
  fs.writeFileSync(path.join(OUT, 'facts.json'), JSON.stringify({ hash: h, tampered: h2, tx: tidy(tx), bob: tidy(bob), net: NET }, null, 1));
  console.log('ok', path.join(OUT, 'demo.webm'), h);
})().catch((e) => { console.error(e); process.exit(1); });
