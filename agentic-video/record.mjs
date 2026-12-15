// Records the demo scene by scene with a CDP screencast (page pixels only, no browser chrome),
// on the agentic site served locally, with a REAL model: the page's provider URL is routed
// to our OpenAI-compatible router (llm-route.mjs). Nothing in the chat is scripted.
// Every scene lasts at least as long as its narration (out/voice/<id>.mp3) plus a short tail.
// Usage: SITE_URL=http://127.0.0.1:8094/ MODEL=minimax-m3.1-flash node record.mjs
// Output: out/scenes/<id>/frames + list.ffconcat + meta.json, out/gallery/*.png, out/llm-log.json
import { createRequire } from 'node:module';
import { mkdirSync, writeFileSync, readFileSync, rmSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { routeLlm, seedSetup, llmLog, inflight, MODEL } from './llm-route.mjs';

const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PLAYWRIGHT || '/fast/projects/crystal-tax-next/node_modules/playwright');
const HERE = dirname(fileURLToPath(import.meta.url));
const OUT = join(HERE, 'out');
const GALLERY = join(OUT, 'gallery'); mkdirSync(GALLERY, { recursive: true });
const SITE = process.env.SITE_URL || 'http://127.0.0.1:8094/';
const LIVE = 'https://glyph-agents.mmix.biz/';
const W = 1440, H = 900;
const PW = 'correct horse battery staple';
// Obviously fake sample content: made-up codes and the BIP-39 test-vector phrase.
const SECRET = [
  'SAMPLE ONLY - not real codes',
  'Email 2FA recovery codes:',
  '7K2M-9QXA  4PZD-81LC  W3TR-6HNB  0YVE-5JKS  M8GU-2FQW',
  'D6RA-3XPL  9NBC-7TZE  H1WK-4MDQ  S5JF-8YVR  C2LO-6EGN',
  'Wallet seed phrase (24 words):',
  'abandon abandon abandon abandon abandon abandon abandon abandon',
  'abandon abandon abandon abandon abandon abandon abandon abandon',
  'abandon abandon abandon abandon abandon abandon abandon art',
].join('\n');
const ASK = {
  plan: 'I have ten 2FA recovery codes and a 24-word seed phrase for half an A4 page, 300 dpi laser printer. Tell me the grid and printed size with 10 px cells, then set the page to 10 px.',
  seal: 'I typed my codes and a password into the page. Please seal them now.',
  verify: 'Verify the glyph, then damage-test it with a 4x4 blot and a JPEG re-save at quality 70.',
  heirs: 'Write instructions for my daughter Anna. The print goes in our home safe; the password is in a sealed envelope with our notary.',
};
const voiceDur = (id) => Number(execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', join(OUT, 'voice', `${id}.mp3`)]).toString());
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const log = (...a) => console.log(new Date().toISOString().slice(11, 19), ...a);
const only = process.argv.slice(2);

const browser = await chromium.launch({ headless: true });
const ctx = await browser.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: 1, locale: 'en-US', acceptDownloads: true });
await routeLlm(ctx);
await ctx.addInitScript((s) => { if (location.port === '8094' || location.hostname === '127.0.0.1') { localStorage.setItem('nsweb-byok-profiles-v1', JSON.stringify(s)); localStorage.setItem('nsweb-railw', '430'); } }, seedSetup());
// A visible cursor drawn in the page (a headless screencast has no OS cursor).
await ctx.addInitScript(() => {
  if (window !== window.top) return;
  const add = () => {
    if (document.getElementById('__cur') || !document.documentElement) return;
    const c = document.createElement('div'); c.id = '__cur';
    c.innerHTML = '<svg width="22" height="28" viewBox="0 0 22 28"><path d="M2 2l0 21 6-5 4 9 4-2-4-8 8-1z" fill="#fff" stroke="#111" stroke-width="1.6" stroke-linejoin="round"/></svg>';
    Object.assign(c.style, { position: 'fixed', left: '0', top: '0', zIndex: 2147483647, pointerEvents: 'none', transform: `translate(${window.__cx || 720}px, ${window.__cy || 450}px)`, transition: 'transform 420ms cubic-bezier(.3,.7,.2,1)' });
    document.documentElement.appendChild(c);
  };
  window.__moveCursor = (x, y) => { add(); window.__cx = x; window.__cy = y; document.getElementById('__cur').style.transform = `translate(${x}px, ${y}px)`; };
  document.addEventListener('DOMContentLoaded', add);
});
const page = await ctx.newPage();
page.on('pageerror', (e) => log('pageerror', e.message.slice(0, 200)));
const cdp = await ctx.newCDPSession(page);
let frames = []; let recording = false;
cdp.on('Page.screencastFrame', async ({ data, metadata, sessionId }) => {
  if (recording) frames.push({ t: metadata.timestamp, data });
  try { await cdp.send('Page.screencastFrameAck', { sessionId }); } catch { /* ignore */ }
});

async function cursorTo(x, y) { await page.evaluate(([x, y]) => window.__moveCursor && window.__moveCursor(x, y), [x, y]).catch(() => {}); await sleep(450); }
async function clickL(loc, opts = {}) {
  await loc.scrollIntoViewIfNeeded().catch(() => {});
  const bb = await loc.boundingBox();
  if (bb) await cursorTo(bb.x + bb.width / 2, bb.y + bb.height / 2);
  await loc.click(opts); await sleep(200);
}
async function shot(name) { await page.screenshot({ path: join(GALLERY, name) }); log('gallery', name); }
async function scrollToY(selector, offset = 0) {
  await page.evaluate(([s, o]) => { const el = document.querySelector(s); window.scrollTo({ top: el.getBoundingClientRect().top + window.scrollY - o, behavior: 'smooth' }); }, [selector, offset]);
  await sleep(900);
}
// Wait until the model turn is over: no request in flight and the chat unchanged for `quiet` ms.
async function waitTurn(quiet = 1800, timeout = 120000) {
  const t0 = Date.now(); let last = ''; let since = Date.now();
  while (Date.now() - t0 < timeout) {
    await sleep(250);
    // Keep the newest steps of the execution log in view, so the tool calls show as they happen.
    const now = await page.evaluate(() => {
      for (const el of [document.querySelector('#ns-log'), document.querySelector('#ns-rows')]) if (el) el.scrollTop = el.scrollHeight;
      return document.querySelector('#ns-msgs')?.innerText || '';
    });
    if (now !== last || inflight() > 0) { last = now; since = Date.now(); }
    if (Date.now() - since >= quiet && Date.now() - t0 > 2500) return;
  }
  log('turn timeout');
}
async function ask(text) {
  await showChat();
  const inp = page.locator('#ns-input'); const bb = await inp.boundingBox();
  await cursorTo(bb.x + 120, bb.y + bb.height / 2); await inp.click(); await sleep(150);
  await page.keyboard.type(text, { delay: 12 });
  await sleep(250);
  await clickL(page.locator('#ns-send'));
}
// The whole assistant (chat, agents and execution log) in the viewport.
async function showChat() {
  await page.evaluate(() => { const el = document.querySelector('#agent-app'); window.scrollTo({ top: el.getBoundingClientRect().top + window.scrollY - 150, behavior: 'smooth' }); });
  await sleep(700);
}
// A take only counts when the model really called the tools the narration talks about.
function mustHaveCalled(from, names) {
  const called = llmLog.slice(from).flatMap((e) => e.tools);
  for (const n of names) if (!called.includes(n)) throw new Error(`take rejected: the model did not call ${n} (called: ${called.join(', ') || 'nothing'})`);
}
async function lastBot() {
  return page.evaluate(() => { const m = [...document.querySelectorAll('#ns-msgs .ns-msg.bot')]; return m.length ? m[m.length - 1].innerText : ''; });
}
async function card(html) {
  await page.goto('about:blank');
  await page.setContent(`<!doctype html><html><head><meta charset="utf-8"><style>
    html,body{margin:0;height:100%;background:#EDEAE3;color:#16181D;font-family:"Noto Sans",system-ui,sans-serif}
    .w{box-sizing:border-box;height:100%;padding:88px 104px;display:grid;grid-template-columns:7fr 5fr;gap:72px;align-items:center}
    h1{font-size:72px;line-height:1.04;margin:0 0 28px;font-weight:800;letter-spacing:-.01em}
    p{font-size:30px;line-height:1.38;margin:0 0 18px;color:#2B2F38;max-width:22em}
    .k{font-size:24px;color:#5B616B;margin-top:36px}
    .g{background:#fff;padding:28px;border:1px solid #C9CED4;justify-self:center}
    .g img{display:block;width:100%;max-width:400px;image-rendering:pixelated}
    ul{font-size:30px;line-height:1.5;padding-left:1.1em;margin:0}
  </style></head><body>${html}</body></html>`);
  await sleep(300);
}
const glyphImg = `data:image/png;base64,${readFileSync(join(HERE, '..', 'agentic', 'tablichka.png')).toString('base64')}`;
async function openSite() {
  await page.goto(SITE, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => /connected/i.test(document.querySelector('#assistant-status')?.textContent || ''), null, { timeout: 30000 });
  await page.evaluate(() => document.fonts.ready); await sleep(800);
}
// A strip on top of a raw file view, standing in for the address bar the screencast does not show.
async function urlStrip(url) {
  await page.evaluate((u) => {
    const s = document.createElement('div');
    s.textContent = u;
    Object.assign(s.style, { position: 'fixed', top: '0', left: '0', right: '0', padding: '12px 24px', background: '#16181D', color: '#fff', font: '600 22px "DejaVu Sans Mono",monospace', zIndex: 2147483646 });
    document.body.style.cssText += ';margin:0;padding:64px 28px 20px;font:19px/1.45 "DejaVu Sans Mono",monospace;background:#fff;color:#16181D';
    document.querySelectorAll('pre').forEach((p) => { p.style.font = 'inherit'; p.style.whiteSpace = 'pre-wrap'; });
    document.body.prepend(s);
  }, url);
}

const results = {};
// The moment a scene's result is on screen: build.py plays the scene up to here faster if the
// live model took longer than the narration, and the rest (the result) at normal speed.
let sceneStart = 0; let mark = null;
const markResult = () => { mark = Date.now() / 1000 - sceneStart; };
// Show the start of the newest answer, then scroll through it.
async function readAnswer(ms) {
  await page.evaluate(() => {
    const box = document.querySelector('#ns-msgs'); const m = [...box.querySelectorAll('.ns-msg.bot')].pop();
    box.scrollTo({ top: m.offsetTop - box.offsetTop - 8, behavior: 'smooth' });
  });
  await sleep(900);
  const steps = Math.max(1, Math.floor(ms / 700));
  for (let i = 0; i < steps; i++) { await page.evaluate(() => document.querySelector('#ns-msgs').scrollBy({ top: 70, behavior: 'smooth' })); await sleep(700); }
}
const scenes = {
  async 's1-problem'() {
    await card(`<div class="w"><div><h1>Paper backups your agent can plan, but never read</h1><ul><li>2FA recovery codes</li><li>a wallet seed phrase</li><li>a note for your family</li></ul><p class="k">The safest copy is offline, on paper. A secret never belongs in an AI chat.</p></div><div class="g"><img src="${glyphImg}" alt=""></div></div>`);
    await cursorTo(1000, 600);
  },
  async 's2-page'() {
    await shot('1-page-hero.png');
    const img = await page.locator('#heroImg').boundingBox(); if (img) await cursorTo(img.x + img.width * 0.6, img.y + img.height * 0.6);
    await sleep(5500);
    await showChat();
    await cursorTo(820, 560);
  },
  async 's3-ask'() {
    await clickL(page.locator('#ns-devtoggle'));
    await ask(ASK.plan);
    results.planStart = llmLog.length;
    await waitTurn();
    results.plan = await lastBot();
    mustHaveCalled(results.planStart, ['website_estimate_capacity', 'website_set_cell_size']);
    await cursorTo(1200, 500);
    await shot('2-chat-tool-calls.png');
  },
  async 's4-seal'() {
    await scrollToY('#seal', 10);
    await clickL(page.locator('#sealText'));
    for (const line of SECRET.split('\n')) { await page.keyboard.insertText(line + '\n'); await sleep(110); }
    await clickL(page.locator('#sealPass')); await page.keyboard.type(PW, { delay: 15 });
    await sleep(300);
    await ask(ASK.seal);
    results.sealStart = llmLog.length;
    const dlg = page.locator('dialog.assistant-review');
    await dlg.waitFor({ timeout: 60000 }).catch(async (e) => {
      log('NO DIALOG. last answer:', (await lastBot()).slice(0, 600));
      for (const x of llmLog.slice(results.sealStart)) log('LLM', x.status, x.model, x.tools.join(','));
      throw e;
    });
    await sleep(900);
    await shot('3-confirmation-dialog.png');
    await sleep(2600);
    await clickL(dlg.getByRole('button', { name: 'Seal to glyph' }));
    await sleep(1200);
  },
  // The seal turn goes on here: the guide verifies and damage-tests on its own, as its
  // instructions say. If this take's model stops after sealing, the visitor asks for it.
  async 's5-verify'() {
    await cursorTo(1150, 420);
    await waitTurn(1500);
    results.seal = await lastBot();
    const tools = llmLog.slice(results.sealStart).flatMap((e) => e.tools);
    if (!tools.includes('website_damage_test')) {
      await ask(ASK.verify);
      await waitTurn(1500);
    }
    results.verify = await lastBot();
    markResult();
    await sleep(2500);
    mustHaveCalled(results.sealStart, ['website_seal_glyph', 'website_verify_glyph', 'website_damage_test']);
    await cursorTo(1200, 520);
    await shot('4-verify-damage-result.png');
  },
  async 's6-heirs'() {
    const from = llmLog.length;
    await ask(ASK.heirs);
    await waitTurn(1800);
    results.heirs = await lastBot();
    markResult();
    await readAnswer(4200);
    mustHaveCalled(from, ['recovery_instructions_writer']);
    await cursorTo(700, 600);
    await shot('5-heirs-instructions.png');
  },
  async 's7-web'() {
    await page.goto(`${LIVE}glyph_vault.network.json`, { waitUntil: 'load' });
    await urlStrip(`${LIVE}glyph_vault.network.json`);
    await cursorTo(700, 400);
    await page.evaluate(() => { const i = document.body.innerText.indexOf('"tools"'); window.scrollTo(0, 0); return i; });
    await sleep(3500);
    // Show the agents list: scroll to "tools".
    await page.evaluate(() => {
      const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
      let n; while ((n = w.nextNode())) { if (n.textContent.includes('"glyph_vault_guide"')) { const r = document.createRange(); r.selectNodeContents(n); const top = r.getBoundingClientRect().top + window.scrollY - 200; window.scrollTo({ top: Math.max(0, top), behavior: 'smooth' }); return; } }
    });
    await sleep(3800);
    await page.goto(`${LIVE}bridge/bridge-actions.js`, { waitUntil: 'load' });
    await urlStrip(`${LIVE}bridge/bridge-actions.js`);
    await page.evaluate(() => {
      const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
      let n; while ((n = w.nextNode())) { const i = n.textContent.indexOf('name: "estimate_capacity"'); if (i >= 0) { const r = document.createRange(); r.setStart(n, i); r.setEnd(n, i + 5); window.scrollTo(0, Math.max(0, r.getBoundingClientRect().top + window.scrollY - 260)); return; } }
    });
    await cursorTo(600, 330);
  },
  async 's8-close'() {
    await card(`<div class="w"><div><h1>Glyph Vault</h1><p>Paper backups your agent can plan, but never read.</p><p style="font-size:40px;font-weight:700;color:#16181D;margin-top:40px">glyph-agents.mmix.biz</p><p class="k">Open agentic website · bring your own key · Apache-2.0</p></div><div class="g"><img src="${glyphImg}" alt=""></div></div>`);
  },
};
const pre = {
  async 's2-page'() { await openSite(); await page.evaluate(() => window.scrollTo(0, 0)); await cursorTo(700, 300); },
};

for (const [id, fn] of Object.entries(scenes)) {
  if (only.length && !only.includes(id)) continue;
  if (pre[id]) await pre[id]();
  const need = voiceDur(id) + 1.2;
  const dir = join(OUT, 'scenes', id); rmSync(dir, { recursive: true, force: true }); mkdirSync(dir, { recursive: true });
  frames = []; recording = true;
  await cdp.send('Page.startScreencast', { format: 'jpeg', quality: 88, maxWidth: W, maxHeight: H, everyNthFrame: 1 });
  const t0 = Date.now() / 1000; sceneStart = t0; mark = null;
  log('scene', id, 'needs', need.toFixed(1), 's');
  await fn();
  const left = need - (Date.now() / 1000 - t0); if (left > 0) await sleep(left * 1000);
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
  writeFileSync(join(dir, 'meta.json'), JSON.stringify({ id, seconds: t1 - t0, voice: need - 1.2, mark, frames: frames.length }, null, 1));
  log('scene', id, 'done', (t1 - t0).toFixed(1), 's,', frames.length, 'frames');
}
// What the model really did, for the README and the report (requests without the system prompt).
writeFileSync(join(OUT, 'llm-log.json'), JSON.stringify({ model: MODEL, calls: llmLog.map(({ req, ...e }) => ({ ...e, lastUser: req?.messages?.filter((m) => m.role === 'user').slice(-1)[0]?.content?.slice?.(0, 200) })), answers: results }, null, 1));
for (const e of llmLog) log('LLM', e.path, e.status, `${e.ms}ms`, e.model, e.tools.join(','));
await browser.close();
