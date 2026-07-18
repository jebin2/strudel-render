// Strudel pattern string -> audio file. A pure renderer: it renders exactly
// what the config asks for. Whether the result loops cleanly is a property of
// the config you pass (an integer `cycles` seams at the pattern boundary; a
// `seamCrossfade` smooths the ringing tail at that boundary) — not a mode this
// library decides for you.
import { execFile } from 'node:child_process';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { promisify } from 'node:util';
import { chromium } from 'playwright-core';

const run = promisify(execFile);
const HOST = join(dirname(fileURLToPath(import.meta.url)), '..', 'dist', 'host.html');

function resolveChromium(executablePath) {
  return executablePath || process.env.STRUDEL_RENDER_CHROMIUM || '/usr/bin/chromium';
}

/**
 * @param {object} opts
 * @param {string} opts.code           Strudel pattern string.
 * @param {string} opts.out            Output path; .mp3 or .wav (inferred).
 * @param {number} [opts.cycles=4]     Cycle count rendered — the loop body. Integer = clean seam.
 * @param {number} [opts.cps=0.5]      Cycles per second. Loop length = cycles / cps seconds.
 * @param {number} [opts.sampleRate=44100]
 * @param {string[]} [opts.sampleMaps] Sample-map URLs to load first. Empty = synth-only, no network.
 * @param {boolean} [opts.soundfonts=false] Register General MIDI soundfont instruments
 *   (gm_* sounds — pads, strings, piano...). Their audio is fetched on demand, so
 *   a render that uses them needs network.
 * @param {number} [opts.seamCrossfade=0] Seconds; >0 crossfades the loop point so it does not click.
 * @param {number|null} [opts.loudnessDb=null] If set, loudnorm integrated-loudness target (e.g. -18).
 * @param {string} [opts.executablePath] Chromium binary. Else $STRUDEL_RENDER_CHROMIUM, else /usr/bin/chromium.
 * @returns {Promise<string>} the output path.
 */
export async function renderStrudel(opts) {
  const {
    code, out,
    cycles = 4, cps = 0.5, sampleRate = 44100,
    sampleMaps = [], soundfonts = false, seamCrossfade = 0, loudnessDb = null,
    executablePath,
  } = opts;
  if (!code) throw new Error('renderStrudel: `code` is required');
  if (!out) throw new Error('renderStrudel: `out` is required');

  const work = await mkdtemp(join(tmpdir(), 'strudel-render-'));
  const rawWav = join(work, 'raw.wav');
  const browser = await chromium.launch({
    executablePath: resolveChromium(executablePath),
    headless: true,
    args: ['--no-sandbox', '--autoplay-policy=no-user-gesture-required'],
  });
  try {
    const context = await browser.newContext({ acceptDownloads: true });
    const page = await context.newPage();
    await page.goto(pathToFileURL(HOST).href);
    await page.waitForFunction('window.strudelRender && typeof window.strudelRender.init === "function"');
    await page.evaluate(() => window.strudelRender.init());
    if (soundfonts) await page.evaluate(() => window.strudelRender.loadSoundfonts());
    for (const url of sampleMaps) {
      await page.evaluate((u) => window.strudelRender.loadSamples(u), url);
    }
    // The offline render takes time proportional to the audio it produces:
    // a flat 120s starved any track longer than a few minutes. Two seconds
    // of budget per rendered second, with the old flat value as the floor.
    const [download] = await Promise.all([
      page.waitForEvent('download', { timeout: Math.max(120000, (cycles / cps) * 2000) }),
      page.evaluate((a) => window.strudelRender.render(a),
        { code, endCycles: cycles, cps, sampleRate }),
    ]);
    await download.saveAs(rawWav);
  } finally {
    await browser.close();
  }

  await encode(rawWav, out, { cycles, cps, seamCrossfade, loudnessDb });
  await rm(work, { recursive: true, force: true });
  return out;
}

// Post-process the raw render into the final file: optionally splice a
// seamless loop, optionally normalize, and mux to the requested container.
async function encode(rawWav, out, { cycles, cps, seamCrossfade, loudnessDb }) {
  const loopSeconds = cycles / cps;
  const filters = [];
  const wav = out.toLowerCase().endsWith('.wav');

  const args = ['-y', '-i', rawWav];
  if (seamCrossfade > 0 && loopSeconds > 2 * seamCrossfade) {
    // Replace the hard loop point (loopSeconds -> 0) with a crossfade of its
    // own tail into its own head, keeping the length exactly loopSeconds:
    //   body[x:L] ++ crossfade(tail[L-x:L], head[0:x])
    // The old discontinuity is smoothed; the rest of the pattern is untouched.
    const x = seamCrossfade, L = loopSeconds;
    args.push('-filter_complex',
      `[0:a]atrim=start=${x}:end=${L},asetpts=N/SR/TB[body];`
      + `[0:a]atrim=start=0:end=${x},asetpts=N/SR/TB[head];`
      + `[0:a]atrim=start=${L - x}:end=${L},asetpts=N/SR/TB[tail];`
      + `[tail][head]acrossfade=d=${x}:c1=tri:c2=tri[seam];`
      + `[body][seam]concat=n=2:v=0:a=1[looped]`
      + (loudnessDb != null ? `;[looped]loudnorm=I=${loudnessDb}:TP=-2[out]` : ''),
      '-map', loudnessDb != null ? '[out]' : '[looped]');
  } else {
    if (loudnessDb != null) filters.push(`loudnorm=I=${loudnessDb}:TP=-2`);
    if (filters.length) args.push('-af', filters.join(','));
  }

  if (wav) args.push('-c:a', 'pcm_s16le');
  else args.push('-c:a', 'libmp3lame', '-q:a', '4');
  args.push(out);

  await run('ffmpeg', args);
}
