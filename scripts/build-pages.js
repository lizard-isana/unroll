import { copyFile, mkdir, readFile, rm, writeFile } from 'node:fs/promises';

const root = new URL('../', import.meta.url);
const output = new URL('build/pages/', root);
const repository = process.env.GITHUB_REPOSITORY ?? 'lizard-isana/unroll';
if (!/^[\w.-]+\/[\w.-]+$/.test(repository)) throw new Error('Expected a GitHub repository');

const tour = await readFile(new URL('examples/tour.html', root), 'utf8');
const ribbon = /(<a class="github-fork-ribbon" href=")https:\/\/github\.com\/[^"]+/;
if (!ribbon.test(tour)) throw new Error('Expected a GitHub ribbon in examples/tour.html');
const page = tour.replace(ribbon, (_, start) => start + 'https://github.com/' + repository);

await rm(output, { recursive: true, force: true });
await mkdir(output, { recursive: true });
await Promise.all([
  writeFile(new URL('index.html', output), page),
  copyFile(new URL('LICENSE', root), new URL('LICENSE', output)),
]);
