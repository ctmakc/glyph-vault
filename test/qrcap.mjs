// Ёмкость QR (байтовый режим) по версиям, измерено библиотекой qrcode: максимальная длина, которую она принимает.
import QR from 'qrcode';
import { writeFileSync } from 'node:fs';
const res = {};
for (const lvl of ['L','M']) { res[lvl] = [];
  for (let v = 1; v <= 40; v++) {
    let lo = 0, hi = 4000;
    while (lo < hi) { const m = Math.ceil((lo+hi)/2); try { QR.create('ÿ'.repeat(0)+Buffer.alloc(m,0x41).toString('latin1').replace(/A/g,'\x80').slice(0,m) ? [{data:Buffer.alloc(m,0x80),mode:'byte'}] : '', {version:v, errorCorrectionLevel:lvl}); lo = m; } catch { hi = m-1; } }
    res[lvl].push(lo);
  } }
writeFileSync('site/qrcap.json', JSON.stringify(res));
console.log('L', res.L.join(','),'\nM', res.M.join(','));
