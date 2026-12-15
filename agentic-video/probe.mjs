// One real chat turn: proves the runtime + router combination calls the site's tools.
import { createRequire } from 'node:module';
import { routeLlm, seedSetup, llmLog, MODEL } from './llm-route.mjs';
const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PLAYWRIGHT || '/fast/projects/crystal-tax-next/node_modules/playwright');
const SITE = process.env.SITE_URL || 'http://127.0.0.1:8094/';
const browser = await chromium.launch({ headless: true });
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
await routeLlm(ctx);
await ctx.addInitScript((s) => { localStorage.setItem('nsweb-byok-profiles-v1', JSON.stringify(s)); }, seedSetup());
const page = await ctx.newPage();
page.on('requestfailed', (r) => console.log('failed', r.url().slice(0, 120)));
page.on('console', (m) => { if (m.type() === 'error') console.log('console', m.text().slice(0, 300)); });
await page.goto(SITE);
await page.waitForSelector('#ns-input', { timeout: 30000 });
await page.waitForTimeout(1500);
console.log('status:', await page.textContent('#assistant-status'));
await page.fill('#ns-input', process.argv[2] || 'I have ten 2FA recovery codes and a 24-word seed phrase. I want a glyph that fits half an A4 page on my 300 dpi laser printer. How big will it be?');
await page.click('#ns-send');
const t0 = Date.now();
let last = '', same = 0;
while (Date.now() - t0 < 180000 && same < 8) { await page.waitForTimeout(500); const now = await page.textContent('#ns-msgs'); same = now === last ? same + 1 : 0; last = now; }
console.log('secs', (Date.now() - t0) / 1000);
console.log('MSGS:', (await page.textContent('#ns-msgs')).slice(-2500));
for (const e of llmLog) console.log('LLM', e.path, e.status, e.ms + 'ms', e.model, e.tools.join(','));
await page.screenshot({ path: new URL('./out/probe.png', import.meta.url).pathname });
await browser.close();
