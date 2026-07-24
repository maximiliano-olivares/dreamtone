# Product Decisions

| Decision | Chosen path | Alternative rejected | Why | Cost / risk |
|---|---|---|---|---|
| Portfolio role | Supporting creator-AI proof | Present as a Splice/Kits feature concept | The product demonstrates transferable audio-inference judgment without implying company-specific validation | Requires a clear explanation of its adjacency |
| Reliable recruiter path | Seeded synthetic demo with two disclosed, reversible corrections | Require microphone capture | The full review, correction, arrangement, playback, and export loop works without permission or timing risk | Does not validate real singing |
| Interpretation model | Preserve `What I sang` and `What I meant` | Replace the performance silently | Creators can see and reverse uncertain inference | Adds a comparison state and explanation burden |
| First playback | Melody solo; chords require an explicit action | Autoplay the full arrangement | The creator should judge transcription quality before accompaniment can mask errors | One extra action before the richer payoff |
| Harmony | Small set of reharmonization directions | Generate a finished song | Keeps the output editable and the creator in control | Narrower creative range |
| Portability | Melody MIDI, full MIDI, and MusicXML | Rendered audio only | Symbolic output continues into a DAW or notation workflow | Export intent still needs user validation |
| Audio runtime | Sampled instruments with synthesized fallback | Require external samples | Playback survives CDN failure | Fallback timbre is less polished |
| Release tests | Deterministic DSP, browser UX, and fallback contracts block release; fake-microphone capture is diagnostic | Treat timing-sensitive fake-device capture as required CI | CI should fail on product regressions, not environment-specific device startup jitter | Microphone reliability remains an explicit open risk |
| Evidence claim | Synthetic fixtures are regression evidence | Market 14/14 fixture matches as user accuracy | The result proves repeatability on modeled defects, not performance across singers and microphones | Less impressive headline, stronger credibility |
