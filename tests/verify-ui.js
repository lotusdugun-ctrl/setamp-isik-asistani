const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const rootDir = path.resolve(__dirname, '..');
const html = fs.readFileSync(path.join(rootDir, 'index.html'), 'utf8');
const solarUiJs = fs.readFileSync(path.join(rootDir, 'js/solar-ui.js'), 'utf8');

// 0. Tüm JS dosyalarının sözdizimi (syntax) doğruluğunu kontrol et
for (const rel of ['js/solar.js', 'js/solar-ui.js', 'sw.js', 'server.js']) {
  const src = fs.readFileSync(path.join(rootDir, rel), 'utf8');
  new vm.Script(src, { filename: rel });
}
console.log('✅ Tüm JS dosyalarının sözdizimi doğrulandı.');

// 1. Tüm getElementById çağrılarının index.html içinde karşılığı olduğunu doğrula
const ids = [...solarUiJs.matchAll(/getElementById\(['"]([^'"]+)['"]\)/g)].map((m) => m[1]);
const dynamicIds = new Set([
  'ctApproachStart',
  'ctApproachHalf',
  'ctEnterCloud',
  'ctCloudHalf',
  'ctExitCloud',
  'ctReset',
  'ctClearHist',
  'fetchWeatherBtnInline'
]);
const missingIds = [...new Set(ids)].filter((id) => !dynamicIds.has(id) && !html.includes(`id="${id}"`));
assert.strictEqual(missingIds.length, 0, `Eksik HTML ID'leri bulundu: ${missingIds.join(', ')}`);
console.log(`✅ DOM ID bütünlüğü doğrulandı (${new Set(ids).size} benzersiz ID eşleşti).`);

// 2. index.html içindeki tüm yerel referansların diskte var olduğunu doğrula
const refs = [...html.matchAll(/(?:src|href)="(\.\/[^"]+)"/g)].map((m) => m[1].split('?')[0]);
for (const ref of refs) {
  const full = path.join(rootDir, ref.slice(2));
  assert.ok(fs.existsSync(full), `Eksik dosya referansı: ${ref}`);
}
console.log(`✅ Tüm HTML dosya referansları diskte doğrulandı (${refs.length} dosya).`);

// 3. sw.js içindeki tüm cache dosyalarının diskte var olduğunu doğrula
const swJs = fs.readFileSync(path.join(rootDir, 'sw.js'), 'utf8');
const swAssets = [...swJs.matchAll(/['"](\.\/[^'"]+)['"]/g)].map((m) => m[1]).filter((a) => a !== './');
for (const a of swAssets) {
  const full = path.join(rootDir, a.slice(2));
  assert.ok(fs.existsSync(full), `sw.js eksik dosya: ${a}`);
}
console.log(`✅ Service Worker önbellek dosyaları doğrulandı (${swAssets.length} dosya).`);
