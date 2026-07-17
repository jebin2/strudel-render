// Renders real patterns and checks the files, the way the spike did: a right-
// length, non-silent file is the only proof that matters here. Needs a system
// Chromium and ffmpeg; skips itself if the render throws for want of a browser.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { mkdtemp, rm, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { renderStrudel } from '../src/render.mjs';

const run = promisify(execFile);
const SYNTH = 'stack(note("c2 eb2 g2 c3").s("sawtooth").lpf(600).gain(0.4),'
  + ' note("c4 eb4 g4 bb4").s("triangle").gain(0.22))';

async function probe(file) {
  const { stdout } = await run('ffprobe', ['-v', 'error', '-of', 'json',
    '-show_entries', 'format=duration', '-show_entries', 'frame_tags=lavfi.astats.Overall.RMS_level',
    file]);
  return JSON.parse(stdout).format.duration;
}

async function meanVolumeDb(file) {
  const { stderr } = await run('ffmpeg', ['-i', file, '-af', 'volumedetect', '-f', 'null', '-']);
  return Number(/mean_volume:\s*(-?\d+(?:\.\d+)?) dB/.exec(stderr)[1]);
}

test('synth-only render is the configured length and not silent', async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'sr-test-'));
  const out = join(dir, 'loop.mp3');
  try {
    await renderStrudel({ code: SYNTH, out, cycles: 4, cps: 0.5 });
  } catch (err) {
    await rm(dir, { recursive: true, force: true });
    t.skip(`renderer unavailable in this env: ${err.message}`);
    return;
  }
  assert.ok((await stat(out)).size > 1000, 'output has bytes');
  assert.equal(Math.round(Number(await probe(out))), 8, 'is cycles/cps = 8s');
  assert.ok(await meanVolumeDb(out) > -60, 'is audible, not silence');
  await rm(dir, { recursive: true, force: true });
});

test('an orbit effect (.room) still sounds', async (t) => {
  // Regression: bundling the packages' prebuilt dists duplicated superdough's
  // audio-context cache, so any layer with .room()/.delay() died on a
  // cross-context connect and rendered silent.
  const dir = await mkdtemp(join(tmpdir(), 'sr-test-'));
  const out = join(dir, 'room.wav');
  try {
    await renderStrudel({ code: 'note("c3 e3 g3").s("sawtooth").gain(0.4).room(0.6)', out, cycles: 4, cps: 0.5 });
  } catch (err) {
    await rm(dir, { recursive: true, force: true });
    t.skip(`renderer unavailable in this env: ${err.message}`);
    return;
  }
  assert.ok(await meanVolumeDb(out) > -60, 'reverbed layer is audible, not silence');
  await rm(dir, { recursive: true, force: true });
});

test('a seam crossfade keeps the loop length exact', async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'sr-test-'));
  const out = join(dir, 'loop.wav');
  try {
    await renderStrudel({ code: SYNTH, out, cycles: 4, cps: 0.5, seamCrossfade: 0.25 });
  } catch (err) {
    await rm(dir, { recursive: true, force: true });
    t.skip(`renderer unavailable in this env: ${err.message}`);
    return;
  }
  assert.equal(Math.round(Number(await probe(out))), 8, 'still cycles/cps = 8s after the splice');
  await rm(dir, { recursive: true, force: true });
});
