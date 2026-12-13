// Bundles the Custom UI (main.js + host.js + ../site/codec.js + @forge/bridge) into static/vault/build.
import { build } from 'esbuild';
import { mkdirSync, copyFileSync, rmSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const src = join(root, 'static/vault/src');
const out = join(root, 'static/vault/build');
rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });
await build({
  entryPoints: [join(src, 'main.js')],
  bundle: true,
  format: 'esm',
  target: 'es2022',
  minify: true,
  sourcemap: false,
  outfile: join(out, 'main.js'),
  logLevel: 'warning',
});
for (const f of ['index.html', 'style.css', 'icon.svg']) copyFileSync(join(src, f), join(out, f));
console.log('built', out);
