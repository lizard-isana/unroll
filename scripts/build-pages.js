import { copyFile, mkdir, readFile, rm, writeFile } from 'node:fs/promises';

const root = new URL('../', import.meta.url);
const output = new URL('build/pages/', root);
const repository = process.env.GITHUB_REPOSITORY ?? 'lizard-isana/unroll';
if (!/^[\w.-]+\/[\w.-]+$/.test(repository)) throw new Error('Expected a GitHub repository');

const tour = await readFile(new URL('examples/tour.html', root), 'utf8');
const ribbon = /(<a class="github-fork-ribbon" href=")https:\/\/github\.com\/[^"]+/;
if (!ribbon.test(tour)) throw new Error('Expected a GitHub ribbon in examples/tour.html');
const page = tour.replace(ribbon, (_, start) => start + 'https://github.com/' + repository);

const samples = [
  'basic.html', 'basic-standalone.html', 'crossfade.html', 'effects.html', 'examples.css',
  'external-progress.html', 'kepler.html', 'playback.html', 'reading.html', 'transitions.html',
];
const runtimes = ['unroll.js', 'unroll-hud.js'];

await rm(output, { recursive: true, force: true });
await Promise.all([
  mkdir(new URL('sample/', output), { recursive: true }),
  mkdir(new URL('dist/', output), { recursive: true }),
]);
await Promise.all([
  writeFile(new URL('index.html', output), page),
  copyFile(new URL('LICENSE', root), new URL('LICENSE', output)),
  ...samples.map(name => copyFile(new URL(`examples/${name}`, root), new URL(`sample/${name}`, output))),
  ...runtimes.map(name => copyFile(new URL(`dist/${name}`, root), new URL(`dist/${name}`, output))),
]);
