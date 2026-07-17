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
  // Both packages point their entry at a prebuilt dist, and @strudel/webaudio's
  // dist inlines its own private copy of superdough's orbit modules. Bundling
  // the dists therefore duplicates superdough's module state: the engine sets
  // the offline render context in one copy while orbit effect sends (.room(),
  // .delay()) read the other, find nothing, spin up a realtime context, and
  // die on a cross-context connect — silencing that whole layer. Bundling from
  // raw sources keeps one module graph and one audio-context cache. A plugin
  // rather than `alias` because alias also rewrites subpath imports like
  // superdough/superdoughoutput.mjs, which already resolve to raw source.
  plugins: [{
    name: 'raw-sources',
    setup(b) {
      const raw = {
        superdough: join(root, 'node_modules', 'superdough', 'index.mjs'),
        '@strudel/webaudio': join(root, 'node_modules', '@strudel', 'webaudio', 'index.mjs'),
      };
      b.onResolve({ filter: /^(superdough|@strudel\/webaudio)$/ }, (args) => ({
        path: raw[args.path],
      }));
      // The raw source leans on vite-plugin-bundle-audioworklet for
      // `import url from './worklets.mjs?audioworklet'`. Emulate it: bundle
      // the worklet file to text and default-export it as a blob URL.
      b.onResolve({ filter: /\?audioworklet$/ }, (args) => ({
        path: join(args.resolveDir, args.path.replace(/\?audioworklet$/, '')),
        namespace: 'audioworklet',
      }));
      b.onLoad({ filter: /.*/, namespace: 'audioworklet' }, async (args) => {
        const worklet = await build({
          entryPoints: [args.path], bundle: true, write: false,
          format: 'iife', target: 'esnext', logLevel: 'error',
        });
        const code = worklet.outputFiles[0].text;
        return {
          contents: `export default URL.createObjectURL(new Blob([${JSON.stringify(code)}], { type: 'text/javascript' }));`,
          loader: 'js',
        };
      });
    },
  }],
});

writeFileSync(
  join(dist, 'host.html'),
  '<!doctype html><html><head><meta charset="utf-8"></head>'
  + '<body><script src="bundle.js"></script></body></html>\n');

console.error('[strudel-render] built dist/bundle.js');
