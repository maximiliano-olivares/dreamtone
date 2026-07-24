# PRD — DreamTone

**Author:** Maximiliano Olivares
**Status:** Prototype iteration; supporting creator-AI portfolio proof

## 1. Problem Statement

Creators often have a melody before they have the notation, harmony, or DAW fluency to preserve it. Transcription tools can produce cleanup work; generative-song products return rendered audio that is difficult to edit; voice-to-MIDI workflows can hide the difference between what was sung and what the system inferred. The valuable product is not automatic perfection. It is a fast, reversible path from vocal intent to an editable musical sketch.

DreamTone tests:

`hum over a click → literal and intent-corrected melody → audible harmony → creator edits → portable MIDI/MusicXML`

## 2. User Persona

- **Primary:** songwriter, producer, or hobbyist who can vocalize an idea but cannot capture it quickly as editable notes and chords.
- **Secondary:** instrumentalist who wants a low-friction melody sketch before entering a DAW.
- **Current workaround:** phone voice memo, manual piano search, audio-to-MIDI cleanup, or a generated song with no symbolic control.

## 3. Jobs to Be Done

- When a melody appears, let me capture it before I forget it.
- Help me hear a cleaned version without hiding what changed from my performance.
- Give me a few tasteful harmonic directions I can audition, not a finished song I cannot control.
- Let me correct the system and export symbolic material into the workflow I already use.
- Tell me when the evidence is synthetic, uncertain, or insufficient.

## 4. Success Metrics

- **Magic-moment rate:** share of first recordings that reach intelligible melody playback without manual pitch edits.
- **Time to first heard sketch:** landing to cleaned melody playback.
- **Correction burden:** reverted intent corrections and manual pitch edits per 10-second recording.
- **Creative continuation:** add-chords, reharmonize, and MIDI/MusicXML export rate.
- **Trust:** share of users who inspect `What I sang`, understand the corrections, and still choose to keep working.
- **Guardrails:** unusable transcription, octave error, clipped input, accompaniment clash, playback failure, and abandonment.

Synthetic regression fixtures must remain labeled `SYNTHETIC`; only consented human tests can become real-user results.

## 5. Requirements

### P0 — Capture and intent pipeline

- Record monophonic voice over a configurable click with a one-bar count-in.
- Disable speech-oriented browser processing that harms musical pitch capture where supported.
- Detect, tune, segment, quantize, and infer the intended melodic path.
- Preserve both literal tuned notes and intent-corrected notes.
- Let the user switch between `What I sang` and `What I meant` and revert individual corrected notes.

### P0 — Musical sketch

- Detect a plausible key and generate an audible chord progression.
- Keep chords off during the first melody playback.
- Support a small set of distinct reharmonization styles and safe voicings below the melody.
- Allow pitch edits, melody/chord mute and solo, and instrument selection.
- Export melody-only MIDI, full MIDI, and MusicXML.

### P0 — Evidence Lens

- Show source type, correction count, median confidence, global tuning adjustment, key, active style, and local-session event counts.
- Explain that the demo and automated fixtures are synthetic.
- Show the user-control contract: compare, revert, reharmonize, export.
- Do not send analytics or audio.

### P1 — Kits portfolio adjacency

- Frame the public case study around productizing uncertain audio output, creator control, evaluation, and export intent.
- Do not imitate Kits branding or claim company-specific insight.
- Link DreamTone as supporting proof beside, not instead of, the dedicated Creator AI Evaluation Lab.

### Accessibility and responsive behavior

- Accessible names for mute/solo, pitch mode, export, and Evidence Lens controls.
- Visible focus, reduced-motion support, and no horizontal overflow at 390, 768, or 1440 px.

## 6. Open Questions

- Which consented human corpus best represents intended users, microphones, ranges, accents, and singing skill?
- Is click-constrained capture acceptable, or must tap-tempo/free-time input enter the next iteration?
- Which correction explanation increases trust without making a creative tool feel clinical?
- Does MIDI export predict retained use, or is DAW drag-and-drop/integration required?
- Which accompaniment failure—harmonic clash, rhythm, voicing, or timbre—most often blocks continued creation?
- How should DreamTone and the dedicated Kits Voice Evaluation Studio be linked without confusing their purposes?
