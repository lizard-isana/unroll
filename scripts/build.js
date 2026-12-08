import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const root = new URL('../', import.meta.url);
const license = await readFile(new URL('LICENSE', root), 'utf8');

await build({
  absWorkingDir: fileURLToPath(root),
  entryPoints: ['src/index.js'],
  bundle: true,
  format: 'iife',
  charset: 'utf8',
  outfile: 'dist/unroll.js',
  banner: { js: `/*!\n${license.trimEnd()}\n*/` },
});
