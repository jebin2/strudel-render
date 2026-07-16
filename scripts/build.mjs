// Bundle the browser entry and write the host page next to it. Runs on
// `npm install` (via prepare), so a git-dependency consumer gets a built
// dist/ without committing the 1 MB bundle.
import { build } from 'esbuild';
import { writeFileSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const dist = join(root, 'dist');
mkdirSync(dist, { recursive: true });

await build({
  entryPoints: [join(root, 'src', 'entry.mjs')],
  bundle: true,
  format: 'iife',
  target: 'esnext',
  outfile: join(dist, 'bundle.js'),
  logLevel: 'error',
});

writeFileSync(
  join(dist, 'host.html'),
  '<!doctype html><html><head><meta charset="utf-8"></head>'
  + '<body><script src="bundle.js"></script></body></html>\n');

console.error('[strudel-render] built dist/bundle.js');
