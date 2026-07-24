# DreamTone

**Hum it. See it. Hear it. Keep it.**

[Launch the live demo](https://maximiliano-olivares.github.io/dreamtone/) ·
[Watch the 77-second walkthrough](media/dreamtone-walkthrough.mp4) ·
[Read the product decisions](docs/decisions.md) ·
[Review the validation evidence](docs/qa.md)

DreamTone is a creator-AI prototype that turns a vocal idea into an editable
melody and harmonic sketch. Its core product decision is to preserve both
`What I sang` and `What I meant` so uncertain audio inference stays visible,
reversible, and portable.

> Portfolio prototype. The built-in demo and automated fixtures are synthetic
> regression evidence—not real-user accuracy or a trained-model benchmark.

![DreamTone seeded synthetic demo entering the melody review flow](media/screenshots/dreamtone-demo.jpg)

The walkthrough includes burned-in captions and is narrated with my verified
ElevenLabs voice clone. [Download the caption file](media/dreamtone-walkthrough.srt).

## The problem

Creators can often sing an idea before they can formalize it. Phone recordings
preserve the sound but not editable notes; audio-to-MIDI tools can create
cleanup work; generated songs can hide the system's interpretation inside a
rendered output. The missing experience is a fast path from vocal intent to a
musical sketch that the creator can inspect, correct, arrange, and keep.

## What the prototype does

- Records a monophonic hum over a one-bar count-in and browser-local click.
- Preserves literal tuned notes beside an intent-corrected melody.
- Makes corrections visible and lets the creator reverse individual choices.
- Detects a plausible key and proposes an editable chord progression.
- Keeps first playback melody-only, then lets the creator add and reharmonize
  accompaniment.
- Offers sampled Grand Piano, Rhodes, E-Piano, Warm Pad, and Nylon Guitar
  sounds with synthesized fallback.
- Exports melody-only MIDI, full MIDI, and MusicXML.
- Exposes source, correction burden, confidence, tuning, style, and local
  interaction evidence without sending analytics or audio.

## The reliable demo path

**Try demo melody** loads a seeded, original synthetic fixture through the real
review, correction, arrangement, playback, and export experience. Two
controlled pitch deviations make the core comparison and reversal interaction
visible every time.

The demo deliberately enters after pitch detection. It proves the downstream
product loop; it does not claim microphone or real-singer accuracy.

## Product walkthrough

### Visible, reversible interpretation

`What I meant` and `What I sang` remain separate. Two controlled deviations
make the correction contract visible, and clicking a corrected piano-roll note
reverts or reapplies the system's choice.

![DreamTone score and piano roll with literal and corrected melody controls](media/screenshots/dreamtone-corrections.jpg)

### Arrangement that stays portable

Harmony is opt-in. Creators can change direction and instrument choices, then
export melody-only MIDI, full MIDI, or MusicXML.

![DreamTone playback, instrument, and symbolic export controls](media/screenshots/dreamtone-arrangement.jpg)

### Evidence Lens

The product exposes source, detected notes, correction count, confidence,
tuning, active harmonic direction, and local-session events beside the
synthetic-data boundary.

![DreamTone Evidence Lens showing the synthetic source and correction evidence](media/screenshots/dreamtone-evidence-lens.jpg)

## Try it

Use the [public GitHub Pages demo](https://maximiliano-olivares.github.io/dreamtone/)
and choose **Try demo melody** for the reliable portfolio path.

To run the same experience locally:

```bash
npm run serve
```

Open `http://127.0.0.1:8900` and choose **Try demo melody**. Microphone capture
requires browser permission; the synthetic demo is the dependable portfolio
path.

## Verification

Install both dependency layers:

```bash
npm install
npm --prefix tests install
```

Run the deterministic release contracts:

```bash
npm test
```

Run the timing-sensitive fake-microphone diagnostic separately:

```bash
npm run test:mic
```

The release suite covers synthetic DSP defects, the complete deterministic
browser experience, sample-failure fallback, exports, Evidence Lens behavior,
and responsive layouts. Fake-device capture remains diagnostic because browser
device-start timing can move frames across the quantization boundary on macOS.
The quality threshold remains 90%; it is not lowered to manufacture a green
result.

See [the complete QA evidence](docs/qa.md).

## Product judgment

| Decision | Product rationale |
|---|---|
| Literal + corrected melody | Trust requires the creator to see what changed |
| Reversible corrections | A recommendation becomes safer when disagreement is cheap |
| Melody-first playback | Chords should not mask a transcription failure |
| Symbolic exports | The sketch should continue into the creator's existing workflow |
| Synthetic disclosure | Regression repeatability is not user validation |
| Diagnostic mic suite | Environment timing should remain visible without making CI dishonest |

## What this is—and is not

DreamTone is supporting evidence for creator-AI product work: evaluation of
uncertain output, visible confidence, reversible decisions, instrumentation,
and a consent-based validation plan. It is independent, not a proposed feature
for or imitation of any specific music company.

Current boundaries:

- Monophonic voice only
- Click-constrained 4/4 capture
- No server, accounts, storage, analytics, or model API
- No human validation corpus yet
- External soundfont samples require a network connection on first load;
  synthesized playback remains available offline

## Portfolio artifacts

- [Product requirements](docs/prd.md)
- [Product decisions and rejected alternatives](docs/decisions.md)
- [Verification evidence](docs/qa.md)
- [75-second walkthrough script](docs/demo-script.md)
- [Repeatable demo-production guide](docs/demo-production.md)
- [Third-party acknowledgements](ACKNOWLEDGEMENTS.md)

Built by [Maximiliano Olivares](https://www.linkedin.com/in/maximilianoolivares/),
Staff AI Product Manager.
