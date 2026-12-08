import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const root = new URL('../', import.meta.url);
const license = await readFile(new URL('LICENSE', root), 'utf8');

await build({
  absWorkingDir: fileURLToPath(root),
  entryPoints: { unroll: 'src/index.js', 'unroll-hud': 'src/hud.js' },
  bundle: true,
  format: 'iife',
  charset: 'utf8',
  outdir: 'dist',
  banner: { js: `/*!\n${license.trimEnd()}\n*/` },
});
