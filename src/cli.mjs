#!/usr/bin/env node
// Thin CLI over renderStrudel, for subprocess callers (e.g. a Python pipeline).
// Reads one JSON options object, on argv or stdin, and prints the output path.
//
//   echo '{"code":"note(\"c a f e\").s(\"sawtooth\")","out":"bed.mp3","cycles":4}' \
//     | strudel-render
//   strudel-render '{"code":"...","out":"bed.mp3"}'
import { readFileSync } from 'node:fs';
import { renderStrudel } from './render.mjs';

function readOptions() {
  const arg = process.argv[2];
  if (arg && arg !== '-') return JSON.parse(arg);
  return JSON.parse(readFileSync(0, 'utf8'));   // stdin
}

try {
  const out = await renderStrudel(readOptions());
  process.stdout.write(out + '\n');
} catch (err) {
  process.stderr.write(`strudel-render: ${err.message}\n`);
  process.exit(1);
}
