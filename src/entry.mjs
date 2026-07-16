// Bundled by esbuild into dist/bundle.js and loaded in a headless page.
// Exposes a tiny window API the Node driver (render.mjs) calls over CDP.
import { evaluate } from '@strudel/transpiler';
import { evalScope } from '@strudel/core';
import * as core from '@strudel/core';
import * as mini from '@strudel/mini';
import * as webaudio from '@strudel/webaudio';

// Register the pattern vocabulary and the built-in synth voices. Sample banks
// are opt-in via loadSamples — a synth-only render needs no network at all.
async function init() {
  await evalScope(core, mini, webaudio);
  if (webaudio.registerSynthSounds) await webaudio.registerSynthSounds();
  return true;
}

async function loadSamples(url) {
  await webaudio.samples(url);
  return true;
}

// renderPatternAudio builds an OfflineAudioContext sized to (endCycles/cps)
// seconds, schedules every hap through superdough, renders to a WAV Blob and
// triggers a browser download — which the Node side catches. `endCycles` is a
// cycle count, so the rendered length is endCycles/cps seconds.
async function render({ code, endCycles, cps, sampleRate }) {
  const result = await evaluate(code);
  const pattern = result?.pattern ?? result;
  await webaudio.renderPatternAudio(
    pattern, cps, 0, endCycles, sampleRate, 128, false, 'loop');
  return true;
}

window.strudelRender = { init, loadSamples, render };
