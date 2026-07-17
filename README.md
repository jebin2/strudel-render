# strudel-render

Render a [Strudel](https://strudel.cc) pattern string to an audio file, headless.

It is a **pure renderer**: it renders exactly what the config asks for. Whether
the output loops cleanly is a property of the config you pass — an integer
`cycles` seams at the pattern boundary, and a `seamCrossfade` smooths the
ringing tail at that boundary — not a mode the library decides for you.

No API key, no GPU. A Strudel pattern is evaluated in a headless Chromium and
rendered through an `OfflineAudioContext` (faster than realtime), then muxed to
`.mp3` or `.wav`.

## Requirements

- A Chromium binary (system `chromium`, or pass `executablePath`).
- `ffmpeg` / `ffprobe` on `PATH`.

`npm install` builds the browser bundle automatically (via `prepare`).

## Programmatic

```js
import { renderStrudel } from 'strudel-render';

await renderStrudel({
  code: 'stack(note("c2 eb2 g2 c3").s("sawtooth").lpf(600), note("c4 eb4 g4 bb4").s("triangle"))',
  out: 'bed.mp3',
  cycles: 4,          // the loop body; integer → clean seam
  cps: 0.5,           // cycles per second → length = cycles / cps = 8s
  seamCrossfade: 0.25,// optional: click-free loop point
  loudnessDb: -18,    // optional: loudnorm target
});
```

## CLI

Takes one JSON options object on argv or stdin, prints the output path:

```sh
echo '{"code":"note(\"c a f e\").s(\"sawtooth\")","out":"bed.mp3","cycles":4}' | strudel-render
```

## Options

| key             | default        | meaning                                                        |
|-----------------|----------------|----------------------------------------------------------------|
| `code`          | (required)     | Strudel pattern string.                                        |
| `out`           | (required)     | Output path; `.mp3` or `.wav` (inferred).                      |
| `cycles`        | `4`            | Cycle count rendered — the loop body. Integer = clean seam.    |
| `cps`           | `0.5`          | Cycles per second. Loop length = `cycles / cps` seconds.       |
| `sampleRate`    | `44100`        |                                                                |
| `sampleMaps`    | `[]`           | Sample-map URLs to load first. Empty = synth-only, no network. |
| `soundfonts`    | `false`        | Register General MIDI instruments (`gm_*`). Fetched on demand. |
| `seamCrossfade` | `0`            | Seconds; `>0` crossfades the loop point so it does not click.  |
| `loudnessDb`    | `null`         | If set, `loudnorm` integrated-loudness target (e.g. `-18`).    |
| `executablePath`| system chromium| Chromium binary; else `$STRUDEL_RENDER_CHROMIUM`.              |

## Notes

Synth voices (oscillators, filters, LFOs, envelopes) render with no network.
Everything sampled fetches on demand and therefore needs network: sample banks
(e.g. drum machines like `RolandTR909`) via `sampleMaps`, and General MIDI
instruments (`gm_pad_warm`, `gm_string_ensemble_1`, ...) via `soundfonts: true`.
A sound name that does not exist renders as silence, not as an error — check
names against `soundfontList` when output is unexpectedly quiet.
