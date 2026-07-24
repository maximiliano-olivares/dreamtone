# Verification Report

**Verified:** July 23, 2026
**Primary environment:** macOS, Chrome, Node.js 24

## Release-blocking contracts

| Suite | Status | Coverage |
|---|---|---|
| Deterministic DSP | **Pass** | Nine synthetic hum/sung defect fixtures matched 14/14 intended notes; key inference and correction revert/reapply checks passed |
| Deterministic browser UX | **Pass** | Seeded 17-note demo, two disclosed corrections, literal/corrected comparison, note reversal, reharmonization, playback, three exports, Evidence Lens, and 390/768/1440 px layouts |
| Offline audio fallback | **Pass** | Aborted sample requests preserved melody and chord playback through synthesized fallback |

The release suite completed with zero console errors, page errors, or failed
requests.

## Public deployment

- GitHub Actions passed the deterministic release suite on Ubuntu 24.04,
  Node.js 24, and Google Chrome 150.
- GitHub Pages deployed the audited `main` commit at
  <https://maximiliano-olivares.github.io/dreamtone/>.
- An anonymous browser session verified the seeded 17-note demo, two visible
  corrections, literal/corrected comparison, note reversal, notation,
  MIDI/MusicXML generation, and Evidence Lens with zero console, page, request,
  or HTTP errors.

## Diagnostic contract

| Suite | Latest result | Interpretation |
|---|---|---|
| Chromium fake-microphone capture | 3/4 cases passed; `hum-aminor` reached 12/14 notes (86%) after one retry | Timing-sensitive macOS fake-device evidence. The unchanged 90% threshold was not lowered. This suite is not a release-blocking CI claim. |

## Evidence boundary

- The deterministic fixtures are original synthetic signals modeling vibrato,
  drift, scoops, consonant holes, repeated syllables, ambiguity, and octave
  errors.
- Matching 14/14 intended notes on those fixtures is regression evidence, not
  population accuracy or real-user validation.
- The built-in demo enters after pitch detection. It exercises the real review,
  correction, arrangement, playback, and export paths, but does not validate
  microphone capture.
- Real-world validation requires diverse, consented singers, microphones,
  ranges, accents, environments, and singing skill.
- Audio and product events remain local to the browser session.
