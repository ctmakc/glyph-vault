// Проверка /scripts в настоящем Chromium: для каждой письменности текст → PNG (скачать) → загрузить PNG → тот же текст байт в байт;
// чужой пароль — отказ; табличка из hero читается; скрины 390 и 1440.
//   node test/e2e-scripts.cjs <url> <папка>
const { chromium } = require('playwright');
const fs = require('fs'); const path = require('path'); const crypto = require('crypto');
const URL = process.argv[2] || 'http://127.0.0.1:8763/scripts';
const OUT = process.argv[3] || path.join(__dirname, 'shots-scripts');
fs.mkdirSync(OUT, { recursive: true });
const sha = (b) => crypto.createHash('sha256').update(b).digest('hex');

(async () => {
  const { SCRIPTS } = await import(path.join(__dirname, '../site/scripts-data.js'));
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true });
  const page = await ctx.newPage();
  const errors = [];
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(URL, { waitUntil: 'networkidle' });
  let fail = 0; const say = (m) => console.log(m);

  for (const [key, s] of Object.entries(SCRIPTS)) {
    const src = Buffer.from(s.text, 'utf8');
    await page.click(`[data-key=${key}]`);
    await page.fill('#encPass', `пароль-${key}`);
    await page.click('#encBtn');
    await page.waitForSelector('#encResult:not([hidden])', { timeout: 60000 });
    const [dl] = await Promise.all([page.waitForEvent('download'), page.click('#encDl')]);
    const png = path.join(OUT, `${key}.glyph.png`); await dl.saveAs(png);
    // чужой пароль
    await page.setInputFiles('#decFile', png);
    await page.fill('#decPass', 'не-тот');
    await page.click('#decBtn');
    await page.waitForFunction(() => document.querySelector('#decMsg').classList.contains('err'), null, { timeout: 60000 });
    const bad = await page.textContent('#decMsg');
    // верный пароль
    await page.fill('#decPass', `пароль-${key}`);
    await page.click('#decBtn');
    await page.waitForSelector('#decResult:not([hidden])', { timeout: 60000 });
    await page.waitForTimeout(900);
    const got = await page.evaluate(() => document.querySelector('#decText').textContent);
    const verdict = await page.textContent('#verdict');
    const hashes = await page.$$eval('#decFacts dd', (d) => d.map((x) => x.textContent));
    const okBytes = Buffer.from(got, 'utf8').equals(src);
    const greens = await page.$$eval('#strip i.ok', (x) => x.length);
    const ok = okBytes && /^Байт в байт/.test(verdict) && hashes[1] === sha(src) && hashes[2] === sha(src) && greens === src.length && /Пароль не подходит/.test(bad);
    if (!ok) fail++;
    say(`${ok ? 'OK  ' : 'FAIL'} ${key}: ${src.length} байт, PNG ${fs.statSync(png).size} Б, sha ${sha(src).slice(0, 16)}…, клеток сверки ${greens}; «${verdict}»; чужой пароль: «${bad}»`);
  }

  // шрифты письменностей пришли со своего домена (грузятся, когда их знаки показаны)
  const fonts = await page.evaluate(async () => { await document.fonts.ready; return ['Noto Sans Cuneiform', 'Noto Sans Canadian Aboriginal', 'Noto Sans Mayan Numerals'].map((f) => [f, [...document.fonts].some((x) => x.family.replace(/"/g, '') === f && x.status === 'loaded')]); });
  if (fonts.some(([, ok]) => !ok)) fail++;
  say(`шрифты: ${fonts.map(([f, ok]) => `${f} ${ok ? 'загружен' : 'НЕТ'}`).join(', ')}`);


  // табличка из hero
  await page.click('[data-demo]'); await page.waitForTimeout(300);
  await page.click('#decBtn'); await page.waitForSelector('#decResult:not([hidden])');
  await page.waitForFunction(() => /Байт в байт|Расхождение|сверять/.test(document.querySelector('#verdict').textContent));
  const hv = await page.textContent('#verdict');
  const hok = /^Байт в байт: 125 из 125/.test(hv); if (!hok) fail++;
  say(`${hok ? 'OK  ' : 'FAIL'} hero: «${hv}»`);

  for (const [w, h] of [[390, 844], [1440, 900]]) {
    await page.setViewportSize({ width: w, height: h });
    await page.evaluate(() => scrollTo(0, 0)); await page.waitForTimeout(500);
    await page.screenshot({ path: path.join(OUT, `scripts-${w}-hero.png`) });
    const H = await page.evaluate(() => document.body.scrollHeight);
    for (let y = 0; y < H; y += 300) { await page.evaluate((yy) => scrollTo(0, yy), y); await page.waitForTimeout(50); }
    await page.waitForTimeout(1000); await page.evaluate(() => scrollTo(0, 0)); await page.waitForTimeout(300);
    await page.evaluate(() => { document.querySelector('.sticky-cta').style.visibility = 'hidden'; });
    await page.screenshot({ path: path.join(OUT, `scripts-${w}-full.png`), fullPage: true });
    await page.evaluate(() => { document.querySelector('.sticky-cta').style.visibility = ''; });
  }
  say(`ошибки консоли: ${errors.length ? errors.join(' | ') : 'нет'}`);
  await browser.close();
  process.exit(fail || errors.length ? 1 : 0);
})();
