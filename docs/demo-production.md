# DreamTone demo production

The public walkthrough is intentionally replaceable. Narration, captions,
screen actions, and the final export are separate inputs, so a UI change does
not require rebuilding the repository.

## Requirements

- Google Chrome or Chromium
- FFmpeg (`FFMPEG_PATH` can override `/opt/homebrew/bin/ffmpeg`)
- Test dependencies installed with `npm --prefix tests install`
- A narration MP3 at `media/working/dreamtone-maxi.mp3`

`media/working/` is ignored by Git. Do not commit raw voice-generation files,
credentials, human recordings, private tabs, or voice-clone source media.

## Replace the walkthrough

1. Update `docs/demo-script.md` and generate the approved narration. The
   published version uses Maxi, Max's verified ElevenLabs voice clone.
2. Save the MP3 as `media/working/dreamtone-maxi.mp3`.
3. Update the timing and text in `media/dreamtone-walkthrough.srt`.
4. Record the deterministic synthetic-demo flow:

   ```bash
   npm run demo:record
   ```

5. Render the caption overlays and final 1080p MP4:

   ```bash
   npm run demo:captions
   npm run demo:render
   ```

6. Review the beginning, correction reversal, arrangement transition,
   Evidence Lens, captions, audio level, disclosure, and final URL before
   replacing `media/dreamtone-walkthrough.mp4`.

For a small UI change, edit the relevant action or pause in
`scripts/record-demo.js` and rerun the three commands. A new product story
should start by revising the storyboard and narration.
