// Records the demo video scene by scene on a live Atlassian site with CDP screencast (page pixels only, no browser chrome).
// Every scene lasts at least as long as its narration line (out/voice/<id>.mp3) plus a short tail.
// Usage: STATE=<playwright storageState.json> SITE=https://<site>.atlassian.net PAGE_ID=<id> ISSUE=OPS-2 node video/record.mjs [sceneId ...]
// Output: out/scenes/<id>/frames + list.ffconcat, out/scenes/<id>/meta.json
import { createRequire } from 'node:module';
import { mkdirSync, writeFileSync, readFileSync, rmSync, existsSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PLAYWRIGHT || 'playwright');
const HERE = dirname(fileURLToPath(import.meta.url));
const OUT = join(HERE, 'out');
const SITE = process.env.SITE; const PAGE_ID = process.env.PAGE_ID; const ISSUE = process.env.ISSUE || 'OPS-2';
const SPACE = process.env.SPACE || 'PLAT';
const W = 1440, H = 900;
const only = process.argv.slice(2);
const PW = 'clay envelope 1900 BC';
const PW2 = 'payroll handover monday';
const SECRET = 'Instagram: northwind.bakery / Tr1angle-Clay-42\nGoogle Business Profile: owner@northwind.example / Wedge-Seal-77\nDomain registrar: northwind-admin / Stylus-Ink-19';
const voiceDur = (id) => Number(execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', join(OUT, 'voice', `${id}.mp3`)]).toString());
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const log = (...a) => console.log(new Date().toISOString().slice(11, 19), ...a);

const browser = await chromium.launch({ headless: true });
const ctx = await browser.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: 1, locale: 'en-US', storageState: process.env.STATE, acceptDownloads: true });
// A visible cursor drawn in the top page (headless screencast has no OS cursor).
await ctx.addInitScript(() => {
  if (window !== window.top) return;
  const add = () => {
    if (document.getElementById('__cur')) return;
    const c = document.createElement('div'); c.id = '__cur';
    c.innerHTML = '<svg width="22" height="28" viewBox="0 0 22 28"><path d="M2 2l0 21 6-5 4 9 4-2-4-8 8-1z" fill="#fff" stroke="#111" stroke-width="1.6" stroke-linejoin="round"/></svg>';
    Object.assign(c.style, { position: 'fixed', left: '0', top: '0', zIndex: 2147483647, pointerEvents: 'none', transform: `translate(${window.__cx || 720}px, ${window.__cy || 450}px)`, transition: 'transform 420ms cubic-bezier(.3,.7,.2,1)' });
    document.documentElement.appendChild(c);
  };
  window.__moveCursor = (x, y) => { add(); window.__cx = x; window.__cy = y; document.getElementById('__cur').style.transform = `translate(${x}px, ${y}px)`; };
  window.__hideCursor = () => { const c = document.getElementById('__cur'); if (c) c.style.display = 'none'; };
  document.addEventListener('DOMContentLoaded', add);
});
const page = await ctx.newPage();
const cdp = await ctx.newCDPSession(page);

let frames = []; let recording = false;
cdp.on('Page.screencastFrame', async ({ data, metadata, sessionId }) => {
  if (recording) frames.push({ t: metadata.timestamp, data });
  try { await cdp.send('Page.screencastFrameAck', { sessionId }); } catch { /* ignore */ }
});

async function cursorTo(x, y) { await page.evaluate(([x, y]) => window.__moveCursor && window.__moveCursor(x, y), [x, y]).catch(() => {}); await sleep(480); }
async function clickL(loc, opts = {}) {
  await loc.scrollIntoViewIfNeeded().catch(() => {});
  const bb = await loc.boundingBox();
  if (bb) await cursorTo(bb.x + bb.width / 2, bb.y + bb.height / 2);
  await loc.click(opts);
  await sleep(250);
}
async function typeL(loc, text) { await clickL(loc); await page.keyboard.insertText(text); await sleep(350); }
async function vault(timeout = 60000) {
  const t0 = Date.now();
  while (Date.now() - t0 < timeout) {
    const f = page.frames().find((x) => x.url().includes('atlassian-dev.net'));
    if (f) { await f.waitForSelector('#app[aria-busy=false]', { timeout: 30000 }); return f; }
    await sleep(500);
  }
  throw new Error('vault frame not found');
}
async function dismissTips() {
  for (const name of ['Got it', 'Dismiss', 'Close']) {
    const b = page.getByRole('button', { name, exact: true });
    if (await b.count()) await b.first().click({ timeout: 2000 }).catch(() => {});
  }
}
async function card(html) {
  await page.goto('about:blank');
  await page.setContent(`<!doctype html><html><head><meta charset="utf-8"><style>
    html,body{margin:0;height:100%;background:#E4E7EA;color:#181A21;font-family:"Noto Sans",system-ui,sans-serif}
    .w{box-sizing:border-box;height:100%;padding:88px 104px;display:grid;grid-template-columns:7fr 5fr;gap:72px;align-items:center}
    h1{font-size:76px;line-height:1.02;margin:0 0 28px;font-weight:800;letter-spacing:-.01em}
    p{font-size:30px;line-height:1.35;margin:0 0 18px;color:#2B2F38;max-width:22em}
    .k{font-size:22px;color:#5B616B;margin-top:36px}
    .g{background:#F2F4F5;padding:28px;border:1px solid #C9CED4;justify-self:center}
    .g img{display:block;width:100%;max-width:420px;image-rendering:pixelated}
    pre{font:22px/1.45 "DejaVu Sans Mono",monospace;background:#181A21;color:#E4E7EA;padding:28px 32px;margin:0;white-space:pre}
    .inks{display:flex;gap:10px;margin:0 0 30px}.inks i{width:34px;height:34px;display:block}
    .cu{font-family:"Noto Sans Cuneiform";font-size:120px;line-height:1;color:#181A21;margin-bottom:18px}
    ul{font-size:28px;line-height:1.45;padding-left:1.1em;margin:0}
  </style></head><body>${html}</body></html>`);
  await sleep(300);
}
const glyphImg = `data:image/png;base64,${readFileSync(join(OUT, 'assets', 'card-glyph.png')).toString('base64')}`;
const inks = '<div class="inks"><i style="background:#181A21"></i><i style="background:#D63422"></i><i style="background:#1C5CD6"></i><i style="background:#109660"></i></div>';

const scenes = {
  async 's0-title'() {
    await card(`<div class="w"><div>${inks}<h1>Glyph Vault for Confluence and Jira</h1><p>Seal a password or a small file into a picture. Only the password opens it.</p><p class="k">A Forge app · Codegeist 2026</p></div><div class="g"><img src="${glyphImg}" alt=""></div></div>`);
  },
  async 's1-page'() {
    await cursorTo(700, 330); await sleep(2200); await cursorTo(900, 360);
  },
  async 's2-seal'() {
    const f = await vault();
    await (await f.frameElement()).scrollIntoViewIfNeeded(); await page.mouse.wheel(0, 260); await sleep(600);
    await clickL(f.locator('#secret'));
    const lines = SECRET.split('\n');
    for (let i = 0; i < lines.length; i++) { await page.keyboard.insertText(lines[i] + (i + 1 < lines.length ? '\n' : '')); await sleep(450); }
    await clickL(f.locator('#pw1')); await page.keyboard.insertText(PW); await sleep(300);
    await clickL(f.locator('#pw2')); await page.keyboard.insertText(PW); await sleep(300);
    await clickL(f.locator('#gname'), { clickCount: 3 }); await page.keyboard.insertText('northwind-accounts'); await sleep(300);
    await clickL(f.locator('#seal'));
    await f.waitForSelector('#seal-out:not([hidden])', { timeout: 60000 });
    await page.mouse.wheel(0, 300); await sleep(500);
    const bb = await f.locator('#seal-canvas').boundingBox(); if (bb) await cursorTo(bb.x + bb.width * 0.8, bb.y + bb.height * 0.85);
  },
  async 's3-attach'() {
    const f = await vault();
    await clickL(f.locator('#attach'));
    await f.waitForFunction(() => /Attached|Could not/.test(document.querySelector('#attach-msg').textContent), null, { timeout: 60000 });
    log('attach:', await f.textContent('#attach-msg'));
    await sleep(2200);
    await page.goto(`${SITE}/wiki/pages/viewpageattachments.action?pageId=${PAGE_ID}`, { waitUntil: 'domcontentloaded' });
    const row = page.getByText('northwind-accounts.glyph.png').first();
    await row.waitFor({ timeout: 20000 }); await sleep(600);
    const rb = await row.boundingBox(); if (rb) await cursorTo(rb.x + rb.width / 2, rb.y + rb.height / 2);
    await sleep(800);
  },
  async 's4-open'(f) {
    await clickL(f.locator('#tab-open'));
    await f.waitForFunction(() => !/Loading/.test(document.querySelector('#list').textContent), null, { timeout: 30000 });
    await clickL(f.locator('#list li', { hasText: 'northwind-accounts.glyph.png' }).locator('button'));
    await sleep(600);
    await typeL(f.locator('#pw3'), 'clay envelope 1900', 45);
    await clickL(f.locator('#open'));
    await f.waitForFunction(() => document.querySelector('#open-msg').className.includes('err'), null, { timeout: 60000 });
    await sleep(1800);
    await clickL(f.locator('#pw3'), { clickCount: 3 }); await page.keyboard.insertText(PW); await sleep(350);
    await clickL(f.locator('#open'));
    await f.waitForSelector('#open-text:not([hidden])', { timeout: 60000 });
    const ok = (await f.inputValue('#plain')) === SECRET; log('confluence round trip', ok ? 'PASS' : 'FAIL');
    await page.mouse.wheel(0, 260); await sleep(400);
    const bb = await f.locator('#plain').boundingBox(); if (bb) await cursorTo(bb.x + 200, bb.y + bb.height / 2);
    return ok;
  },
  async 's5-jira'() {
    await clickL(page.locator('[data-testid$="apps-button-dropdown--trigger"]').first()); await sleep(800);
    await clickL(page.getByText('Glyph Vault', { exact: true }).last());
    const f = await vault();
    await (await f.frameElement()).scrollIntoViewIfNeeded(); await sleep(300);
    await clickL(f.locator('input[name=src][value=file]'));
    await f.setInputFiles('#file', join(OUT, 'assets', 'payroll-recovery-codes.pdf'));
    await sleep(500);
    await typeL(f.locator('#pw1'), PW2, 40); await typeL(f.locator('#pw2'), PW2, 40);
    await clickL(f.locator('#seal'));
    await f.waitForSelector('#seal-out:not([hidden])', { timeout: 60000 });
    await clickL(f.locator('#attach'));
    await f.waitForFunction(() => /Attached|Could not/.test(document.querySelector('#attach-msg').textContent), null, { timeout: 60000 });
    log('jira attach:', await f.textContent('#attach-msg'));
    await sleep(800);
    await clickL(f.locator('#tab-open'));
    await f.waitForFunction(() => !/Loading/.test(document.querySelector('#list').textContent), null, { timeout: 30000 });
    await clickL(f.locator('#list li', { hasText: 'payroll-recovery-codes.glyph.png' }).locator('button'));
    await typeL(f.locator('#pw3'), PW2, 40);
    await clickL(f.locator('#open'));
    await f.waitForSelector('#open-file:not([hidden])', { timeout: 60000 });
    const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 15000 }).catch(() => null), clickL(f.locator('#save'))]);
    const same = dl ? Buffer.compare(readFileSync(await dl.path()), readFileSync(join(OUT, 'assets', 'payroll-recovery-codes.pdf'))) === 0 : false;
    log('jira file round trip', same ? 'PASS' : 'FAIL');
    await sleep(800);
    return same;
  },
  async 's6-robust'(f) {
    const jpgPath = join(OUT, 'assets', 'northwind-accounts-forwarded.jpg');
    await clickL(f.locator('#tab-open'));
    await f.waitForFunction(() => !/Loading/.test(document.querySelector('#list').textContent), null, { timeout: 30000 });
    const pick = f.locator('label[for=pick]'); const bb = await pick.boundingBox(); if (bb) await cursorTo(bb.x + 60, bb.y + bb.height / 2);
    await f.setInputFiles('#pick', jpgPath);
    await sleep(1500);
    await typeL(f.locator('#pw3'), PW, 40);
    await clickL(f.locator('#open'));
    await f.waitForSelector('#open-text:not([hidden])', { timeout: 60000 });
    const facts = (await f.textContent('#open-facts')).replace(/\s+/g, ' ');
    const ok = (await f.inputValue('#plain')) === SECRET; log('damaged copy', ok ? 'PASS' : 'FAIL', facts);
    await page.mouse.wheel(0, 280); await sleep(500);
    const fb = await f.locator('#open-facts').boundingBox(); if (fb) await cursorTo(fb.x + 150, fb.y + 30);
    return { ok, facts };
  },
  async 's6-prep'() {
    // Damage a copy of the attached glyph: a pen line, then JPEG quality 92.
    const res = await ctx.request.get(`${SITE}/wiki/download/attachments/${PAGE_ID}/northwind-accounts.glyph.png`);
    const png = await res.body();
    const tmp = await ctx.newPage();
    await tmp.setContent('<canvas id="c"></canvas>');
    const jpg = Buffer.from(await tmp.evaluate(async (b64) => {
      const img = new Image(); img.src = `data:image/png;base64,${b64}`; await img.decode();
      const c = document.getElementById('c'); c.width = img.width; c.height = img.height; const x = c.getContext('2d'); x.drawImage(img, 0, 0);
      x.strokeStyle = '#1C5CD6'; x.lineWidth = 4; x.lineCap = 'round'; x.beginPath();
      x.moveTo(c.width * 0.25, c.height * 0.45); x.bezierCurveTo(c.width * 0.45, c.height * 0.25, c.width * 0.55, c.height * 0.75, c.width * 0.75, c.height * 0.5); x.stroke();
      const b = await new Promise((r) => c.toBlob(r, 'image/jpeg', 0.92)); return [...new Uint8Array(await b.arrayBuffer())];
    }, png.toString('base64')));
    await tmp.close();
    writeFileSync(join(OUT, 'assets', 'northwind-accounts-forwarded.jpg'), jpg);
  },
  async 's7-tech'() {
    await card(`<div class="w" style="grid-template-columns:6fr 6fr"><div><h1 style="font-size:60px">Built on Forge</h1><ul><li>Custom UI, two modules: Confluence <b>macro</b> and Jira <b>issue panel</b></li><li>No backend functions, no app storage, no egress</li><li>Forge: eligible for Runs on Atlassian</li><li>Codec: PBKDF2-SHA256 600,000 rounds, AES-256-GCM, Reed–Solomon</li><li>Open source, Apache-2.0: github.com/ctmakc/glyph-vault</li></ul></div><pre>modules:
  macro:
    - key: glyph-vault-macro
      resource: vault
      render: default
  jira:issuePanel:
    - key: glyph-vault-issue-panel
      resource: vault
      render: default
resources:
  - key: vault
    path: static/vault/build
permissions:
  scopes:
    - read:attachment:confluence
    - write:confluence-file
    - read:jira-work
    - write:jira-work
    - ...</pre></div>`);
  },
  async 's8-close'() {
    await card(`<div class="w"><div><div class="cu">𒁾</div><h1 style="font-size:64px">A clay envelope for the cloud</h1><p>Merchants of the second millennium BC sealed contracts in clay envelopes. Glyph Vault seals secrets in pictures.</p><p class="k">github.com/ctmakc/glyph-vault · glyph.mmix.biz</p></div><div class="g"><img src="${glyphImg}" alt=""></div></div>`);
  },
};

async function openPage() {
  await page.goto(`${SITE}/wiki/spaces/${SPACE}/pages/${PAGE_ID}`, { waitUntil: 'domcontentloaded' });
  const f = await vault(); await dismissTips(); await sleep(1500); return f;
}
const pre = {
  async 's1-page'() { const f = await openPage(); await page.evaluate(() => window.scrollTo(0, 0)); return f; },
  async 's4-open'() { const f = await openPage(); await (await f.frameElement()).scrollIntoViewIfNeeded(); await page.mouse.wheel(0, 200); await sleep(400); return f; },
  async 's5-jira'() {
    await page.goto(`${SITE}/browse/${ISSUE}`, { waitUntil: 'domcontentloaded' });
    await page.getByRole('heading', { level: 1 }).first().waitFor({ timeout: 30000 }); await sleep(3000); await dismissTips(); return null;
  },
  async 's6-robust'() { await scenes['s6-prep'](); const f = await openPage(); await (await f.frameElement()).scrollIntoViewIfNeeded(); await page.mouse.wheel(0, 200); await sleep(400); return f; },
};
const results = {};
let vaultFrame = null;
for (const [id, fn] of Object.entries(scenes)) {
  if (id === 's6-prep' || (only.length && !only.includes(id))) continue;
  if (pre[id]) vaultFrame = await pre[id]();
  const need = voiceDur(id) + 1.2;
  const dir = join(OUT, 'scenes', id); rmSync(dir, { recursive: true, force: true }); mkdirSync(dir, { recursive: true });
  frames = []; recording = true;
  await cdp.send('Page.startScreencast', { format: 'jpeg', quality: 88, maxWidth: W, maxHeight: H, everyNthFrame: 1 });
  const t0 = Date.now() / 1000;
  log('scene', id, 'needs', need.toFixed(1), 's');
  results[id] = await fn(vaultFrame);
  const left = need - (Date.now() / 1000 - t0); if (left > 0) await sleep(left * 1000);
  // force one last frame so the scene end is well defined
  await page.evaluate(() => window.__moveCursor && window.__moveCursor(window.__cx + 0.1, window.__cy)).catch(() => {});
  await sleep(150);
  const t1 = Date.now() / 1000;
  await cdp.send('Page.stopScreencast'); recording = false;
  if (!frames.length) throw new Error(`${id}: no frames`);
  const start = frames[0].t; const lines = ['ffconcat version 1.0'];
  frames.forEach((fr, i) => {
    const name = `${String(i).padStart(5, '0')}.jpg`; writeFileSync(join(dir, name), Buffer.from(fr.data, 'base64'));
    const next = i + 1 < frames.length ? frames[i + 1].t : start + (t1 - t0);
    lines.push(`file ${name}`, `duration ${Math.max(0.001, next - fr.t).toFixed(4)}`);
  });
  lines.push(`file ${String(frames.length - 1).padStart(5, '0')}.jpg`);
  writeFileSync(join(dir, 'list.ffconcat'), lines.join('\n') + '\n');
  writeFileSync(join(dir, 'meta.json'), JSON.stringify({ id, seconds: t1 - t0, frames: frames.length, result: results[id] ?? null }, null, 1));
  log('scene', id, 'done', (t1 - t0).toFixed(1), 's,', frames.length, 'frames');
}
if (process.env.STATE_OUT) await ctx.storageState({ path: process.env.STATE_OUT });
await browser.close();
console.log(JSON.stringify(results));
