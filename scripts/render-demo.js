'use strict';

const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');

const ROOT = path.resolve(__dirname, '..');
const FFMPEG = process.env.FFMPEG_PATH || '/opt/homebrew/bin/ffmpeg';
const VIDEO = path.join(ROOT, 'media', 'working', 'dreamtone-screen.webm');
const AUDIO = path.join(ROOT, 'media', 'working', 'dreamtone-maxi.mp3');
const SRT = path.join(ROOT, 'media', 'dreamtone-walkthrough.srt');
const CAPTIONS = path.join(ROOT, 'media', 'working', 'captions');
const OUTPUT = path.join(ROOT, 'media', 'dreamtone-walkthrough.mp4');

function seconds(timestamp) {
  const [hours, minutes, rest] = timestamp.split(':');
  const [whole, milliseconds] = rest.split(',');
  return Number(hours) * 3600 + Number(minutes) * 60 + Number(whole) + Number(milliseconds) / 1000;
}

function cuesFromSrt(source) {
  return source.trim().split(/\n\s*\n/).map(block => {
    const lines = block.split(/\r?\n/);
    const [start, end] = lines[1].split(' --> ');
    return { index: Number(lines[0]), start: seconds(start), end: seconds(end) };
  });
}

const cues = cuesFromSrt(fs.readFileSync(SRT, 'utf8'));
const args = ['-y', '-i', VIDEO, '-i', AUDIO];
for (const cue of cues) {
  args.push('-loop', '1', '-i', path.join(CAPTIONS, `${String(cue.index).padStart(3, '0')}.png`));
}

const filters = ['[0:v]tpad=stop_mode=clone:stop_duration=10,scale=1920:1080:flags=lanczos[v0]'];
cues.forEach((cue, index) => {
  const input = index + 2;
  filters.push(`[${input}:v]format=rgba[c${index}]`);
  filters.push(
    `[v${index}][c${index}]overlay=0:880:enable='between(t,${cue.start.toFixed(3)},${cue.end.toFixed(3)})'[v${index + 1}]`
  );
});
filters.push('[1:a]loudnorm=I=-16:LRA=11:TP=-1.5[a]');

args.push(
  '-filter_complex', filters.join(';'),
  '-map', `[v${cues.length}]`,
  '-map', '[a]',
  '-shortest',
  '-r', '30',
  '-c:v', 'libx264',
  '-preset', 'medium',
  '-crf', '22',
  '-pix_fmt', 'yuv420p',
  '-c:a', 'aac',
  '-b:a', '160k',
  '-ar', '48000',
  '-movflags', '+faststart',
  OUTPUT
);

const result = spawnSync(FFMPEG, args, { stdio: 'inherit' });
process.exit(result.status ?? 1);
