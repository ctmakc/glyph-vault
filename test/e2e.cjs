// Проверка страницы в настоящем Chromium: интерфейс запечатать → скачать PNG → раскрыть → sha256; чужой пароль; замер скорости; скрины 390 и 1440.
const { chromium } = require('playwright');
const fs = require('fs'); const path = require('path'); const crypto = require('crypto');
const URL = process.argv[2] || 'http://127.0.0.1:8763/';
const OUT = process.argv[3] || path.join(__dirname, 'shots');
const BENCH = process.env.BENCH === '1';
fs.mkdirSync(OUT, { recursive: true });
const sha = (b) => crypto.createHash('sha256').update(b).digest('hex');

async function fullShot(page, file) {
  // проматываем страницу, чтобы все строки раскрылись
  const h = await page.evaluate(() => document.body.scrollHeight);
  for (let y = 0; y < h; y += 300) { await page.evaluate((yy) => window.scrollTo(0, yy), y); await page.waitForTimeout(60); }
  await page.waitForTimeout(1200);
  await page.evaluate(() => window.scrollTo(0, 0)); await page.waitForTimeout(400);
  await page.evaluate(() => { document.querySelector('.sticky-cta').style.visibility = 'hidden'; });
  await page.screenshot({ path: file, fullPage: true });
  await page.evaluate(() => { document.querySelector('.sticky-cta').style.visibility = ''; });
}

(async () => {
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true });
  const page = await ctx.newPage();
  const errors = [];
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(URL, { waitUntil: 'networkidle' });
  const log = [];
  const say = (m) => { console.log(m); log.push(m); };

  // 1) интерфейс: файл 50 КБ случайных байт
  const src = crypto.randomBytes(50000); const srcPath = path.join(OUT, 'probe.bin'); fs.writeFileSync(srcPath, src);
  await page.setInputFiles('#sealFile', srcPath);
  await page.fill('#sealPass', 'проверка-123');
  await page.click('#sealBtn');
  await page.waitForSelector('#sealResult:not([hidden])', { timeout: 60000 });
  const [dl] = await Promise.all([page.waitForEvent('download'), page.click('#sealDl')]);
  const pngPath = path.join(OUT, 'probe.glyph.png'); await dl.saveAs(pngPath);
  // отпечаток для реестра Gno.land = SHA-256 скачанного PNG
  const pngSha = sha(fs.readFileSync(pngPath));
  const sealHash = (await page.textContent('#sealHash')).trim();
  const sealHref = await page.getAttribute('#sealSealLink', 'href');
  const ledgerOk = sealHash === pngSha && sealHref.endsWith(`func=SealHash&hash=${pngSha}`)
    && (await page.getAttribute('#sealCheckLink', 'href')).endsWith(`:seal/${pngSha}`);
  say(`Реестр: отпечаток под табличкой ${ledgerOk ? 'совпал с SHA-256 скачанного PNG' : 'НЕ совпал'} (${pngSha.slice(0, 16)}…)`);
  await page.screenshot({ path: path.join(OUT, 'ledger-seal-1440.png'), clip: await page.locator('#sealResult').boundingBox() });
  await page.setInputFiles('#openFile', pngPath);
  await page.fill('#openPass', 'проверка-123');
  await page.click('#openBtn');
  await page.waitForSelector('#openResult:not([hidden])', { timeout: 60000 });
  const [dl2] = await Promise.all([page.waitForEvent('download'), page.click('#openDl')]);
  const backPath = path.join(OUT, 'probe.back.bin'); await dl2.saveAs(backPath);
  const same = sha(fs.readFileSync(backPath)) === sha(src);
  const openHashOk = (await page.textContent('#openHash')).trim() === pngSha;
  say(`Реестр, раскрытие: отпечаток ${openHashOk ? 'совпал' : 'НЕ совпал'}`);
  say(`Интерфейс: 50 000 Б → PNG ${fs.statSync(pngPath).size} Б → обратно, sha256 ${same ? 'совпал' : 'НЕ совпал'} (${sha(src).slice(0, 16)}…)`);
  await page.fill('#openPass', 'чужой');
  await page.click('#openBtn');
  await page.waitForFunction(() => document.querySelector('#openMsg').classList.contains('err'), null, { timeout: 60000 });
  say(`Интерфейс, чужой пароль: «${await page.textContent('#openMsg')}»`);
  // табличка из первого экрана
  await page.click('#useHero');
  await page.waitForTimeout(300);
  await page.click('#openBtn');
  await page.waitForSelector('#openText:not([hidden])', { timeout: 60000 });
  say(`Табличка из первого экрана: «${(await page.textContent('#openText')).slice(0, 60)}…»`);
  // JPEG: пересжатие табличек 10 px
  const jpeg = await page.evaluate(async () => {
    const { encodeToGlyph, decodeFromGlyph } = await import('./codec.js');
    const out = [];
    for (const [c, q] of [[10, 0.92], [10, 0.8], [6, 0.92]]) {
      const bytes = crypto.getRandomValues(new Uint8Array(4000));
      const img = await encodeToGlyph({ name: 'j.bin', bytes, password: 'p', cellPx: c });
      const cv = document.createElement('canvas'); cv.width = img.width; cv.height = img.height;
      cv.getContext('2d').putImageData(new ImageData(img.rgba, img.width, img.height), 0, 0);
      const blob = await new Promise((r) => cv.toBlob(r, 'image/jpeg', q));
      const bmp = await createImageBitmap(blob); const c2 = document.createElement('canvas'); c2.width = bmp.width; c2.height = bmp.height;
      const x = c2.getContext('2d'); x.drawImage(bmp, 0, 0); const d = x.getImageData(0, 0, bmp.width, bmp.height);
      try { const r = await decodeFromGlyph({ rgba: d.data, width: d.width, height: d.height, password: 'p' }); out.push(`клетка ${c} px, JPEG ${q}: ${r.bytes.every((b, i) => b === bytes[i]) ? 'OK' : 'FAIL'}, исправлено ${r.fixed} байт`); }
      catch (e) { out.push(`клетка ${c} px, JPEG ${q}: FAIL ${e.message}`); }
    }
    return out;
  });
  jpeg.forEach((j) => say('JPEG ' + j));

  if (BENCH) {
    const d = await page.evaluate(() => window.glyphBench());
    const ua = await page.evaluate(() => navigator.userAgent.match(/Chrome\/[\d]+/)[0]);
    d.when = new Date().toLocaleDateString('ru-RU', { timeZone: 'America/Toronto' });
    d.where = `Chromium (${ua.replace('/', ' ')}) на сервере MMIX, Linux x86-64, один поток`;
    fs.writeFileSync(path.join(__dirname, '..', 'site', 'speed-ref.json'), JSON.stringify(d));
    say('Замер: ' + JSON.stringify(d.rows.map((r) => [r.size, Math.round(r.kdf), Math.round(r.seal), Math.round(r.open)])));
  }

  await page.reload({ waitUntil: 'networkidle' });
  await fullShot(page, path.join(OUT, 'full-1440.png'));
  await page.screenshot({ path: path.join(OUT, 'hero-1440.png') });
  const m = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  const mp = await m.newPage();
  mp.on('pageerror', (e) => errors.push(e.message));
  await mp.goto(URL, { waitUntil: 'networkidle' });
  await mp.waitForTimeout(1800);
  await mp.screenshot({ path: path.join(OUT, 'hero-390.png') });
  await fullShot(mp, path.join(OUT, 'full-390.png'));
  await mp.evaluate(() => window.scrollTo(0, 2400)); await mp.waitForTimeout(800);
  await mp.screenshot({ path: path.join(OUT, 'mid-390.png') });
  const overflow = await mp.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  say(`Ширина на 390: лишних ${overflow} px`);
  say(`Ошибки консоли: ${errors.length ? errors.join(' | ') : 'нет'}`);
  fs.writeFileSync(path.join(OUT, 'e2e.log'), log.join('\n') + '\n');
  await browser.close();
  process.exit(same && ledgerOk && openHashOk && !errors.length ? 0 : 1);
})().catch((e) => { console.error(e); process.exit(2); });
