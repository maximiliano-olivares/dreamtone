/* Synthetic voice generator for DreamTone stress tests.
 * Shared core (synthVoice) with two presets:
 *   synthHum  — the original hum fixtures: odd-dominant triangle-ish tone lowpassed
 *               ~1.2 kHz, 5.5 Hz ±35¢ vibrato, +15¢ drift, portamento glides,
 *               voiced re-articulation dips on repeated pitches, breath noise,
 *               onsets ~40 ms late.
 *   synthSung — sung-words fixtures: formant-ish tone (F1≈520 Hz, F2≈1450 Hz)
 *               plus configurable defects: global detune, linear drift, onset
 *               scoops, unvoiced consonant holes inside notes, la-la-la voiced
 *               pulses, a deliberately ambiguous note, and a subharmonic
 *               ("vocal fry") note that YIN detects an octave low.
 */
'use strict';

const SR = 48000;

function midiToFreq(m) { return 440 * Math.pow(2, (m - 69) / 12); }

/**
 * notes: [{start(beats), dur(beats), midi}] on the click grid (idx = array order).
 * Returns Float32Array covering [0, bars*4*spb + tail], melody grid at t=0.
 */
function synthVoice(notes, bpm, bars, opts = {}) {
  const o = Object.assign({
    lateSec: 0.040, glideSec: 0.080, vibHz: 5.5, vibCents: 35,
    detuneCents: 0, driftCents: 0,
    scoopCents: 0, scoopSec: 0.07,
    dipBottom: 0.32, dipSec: 0.15,
    holes: false, holeSec: 0.09,
    formants: false,
    extraCents: {}, fry: {},
    tail: 0.5,
  }, opts);
  const spb = 60 / bpm;
  const totalSec = bars * 4 * spb + o.tail;
  const N = Math.ceil(totalSec * SR);
  const out = new Float32Array(N);

  // events with deterministic per-note jitter
  const evs = notes.map((n, i) => {
    const jit = (Math.sin(i * 12.9898) * 43758.5453 % 1) * 0.024 - 0.012;
    return {
      idx: i,
      on: n.start * spb + o.lateSec + jit,
      off: (n.start + n.dur) * spb + o.lateSec + jit,
      midi: n.midi,
      gridStart: n.start, gridEnd: n.start + n.dur,
    };
  }).sort((a, b) => a.on - b.on);

  // regions: contiguous chains; same-pitch boundary = voiced dip; diff pitch = glide
  const regions = [];
  let reg = null;
  for (let i = 0; i < evs.length; i++) {
    const e = evs[i], prev = i > 0 ? evs[i - 1] : null;
    const contiguous = prev && Math.abs(prev.gridEnd - e.gridStart) < 0.13;
    const seg = { t0: e.on, t1: e.off, midi: e.midi, idx: e.idx,
                  dipAt: !!(contiguous && prev.midi === e.midi),
                  fry: !!o.fry[e.idx] };
    if (reg && contiguous) {
      reg.segs.push(seg); reg.t1 = e.off;
    } else {
      if (reg) regions.push(reg);
      reg = { t0: e.on, t1: e.off, segs: [seg] };
    }
  }
  if (reg) regions.push(reg);
  for (let i = 0; i < regions.length; i++) {
    const nx = regions[i + 1];
    if (nx && regions[i].t1 > nx.t0 - 0.02) regions[i].t1 = nx.t0 - 0.02;
  }

  // unvoiced consonant holes inside long notes
  const holes = [];
  if (o.holes) {
    for (const e of evs) {
      if (e.gridEnd - e.gridStart >= 0.9) {
        const h0 = e.on + 0.38 * (e.off - e.on);
        holes.push([h0, h0 + o.holeSec]);
      }
    }
  }
  const holeMul = t => {
    for (const [a, b] of holes) {
      if (t > a - 0.008 && t < b + 0.008) {
        if (t < a) return (a - t) / 0.008;
        if (t > b) return (t - b) / 0.008;
        return 0;
      }
    }
    return 1;
  };

  const dipMul = (reg2, t) => {
    let mul = 1;
    for (const s of reg2.segs) {
      if (!s.dipAt) continue;
      const c = s.t0, w = o.dipSec;
      if (t > c - w / 2 && t < c + w / 2) {
        const ph = (t - (c - w / 2)) / w;                 // 0..1
        const shape = Math.sin(Math.PI * ph);             // 0→1→0
        mul = Math.min(mul, 1 - (1 - o.dipBottom) * shape * shape);
      }
    }
    return mul;
  };

  const NH = 12;
  let phase = 0;
  const vibPhase0 = 0.7;
  for (const r of regions) {
    const i0 = Math.max(0, Math.floor(r.t0 * SR));
    const i1 = Math.min(N - 1, Math.ceil(r.t1 * SR));
    for (let i = i0; i <= i1; i++) {
      const t = i / SR;
      // active seg + portamento glide toward next different-pitch seg
      let seg = r.segs[0], si = 0;
      for (let k = 0; k < r.segs.length; k++) if (t >= r.segs[k].t0 - 1e-9) { seg = r.segs[k]; si = k; }
      let midi = seg.midi;
      const nx = r.segs[si + 1];
      if (nx && nx.midi !== seg.midi && t > nx.t0 - o.glideSec && t < nx.t0 + o.glideSec * 0.25) {
        const u = Math.min(1, Math.max(0, (t - (nx.t0 - o.glideSec)) / (o.glideSec * 1.25)));
        const e2 = u * u * (3 - 2 * u);
        midi = seg.midi + (nx.midi - seg.midi) * e2;
      }
      // onset scoop (each note starts low, glides up)
      if (o.scoopCents) {
        const dt = t - seg.t0;
        if (dt >= 0 && dt < o.scoopSec) midi += (o.scoopCents / 100) * (1 - dt / o.scoopSec);
      }
      const vib = o.vibCents * Math.sin(2 * Math.PI * o.vibHz * t + vibPhase0);
      const drift = o.driftCents * (t / totalSec);
      const extra = o.extraCents[seg.idx] || 0;
      const cents = vib + drift + o.detuneCents + extra;
      const f = midiToFreq(midi + cents / 100);
      const fund = seg.fry ? f / 2 : f;
      phase += 2 * Math.PI * fund / SR;
      // envelope
      const aIn = Math.min(1, (t - r.t0) / 0.055);
      const aOut = Math.min(1, (r.t1 - t) / 0.060);
      let env = Math.max(0, Math.min(aIn, aOut));
      env *= (1 + 0.02 * Math.sin(2 * Math.PI * o.vibHz * t));
      env *= dipMul(r, t) * holeMul(t);
      if (env <= 0) continue;
      // harmonic stack
      let smp = 0;
      if (seg.fry) {
        // subharmonic voice: TRUE-note harmonics (even multiples of fund) dominate,
        // half-series (odd multiples) weak — YIN locks an octave low, but the CMND
        // at half the period stays fairly low (the octLow cue the intent HMM uses).
        for (let h = 1; h <= 16; h++) {
          const fh = fund * h;
          if (fh > SR * 0.45) break;
          const base = (h % 2 === 0) ? 1 / Math.pow(h / 2, 1.15) : 0.36 / Math.pow((h + 1) / 2, 1.3);
          const lp = 1 / (1 + Math.pow(fh / 1200, 2));
          smp += base * lp * Math.sin(h * phase);
        }
      } else {
        for (let h = 1; h <= NH; h++) {
          const fh = fund * h;
          if (fh > SR * 0.45) break;
          let base = (h % 2 === 1) ? 1 / (h * h) : 0.25 / (h * h);   // odd-dominant
          if (o.formants) {
            base *= 1 + 2.2 * Math.exp(-Math.pow((fh - 520) / 260, 2))
                      + 1.4 * Math.exp(-Math.pow((fh - 1450) / 380, 2));
          }
          const lp = 1 / (1 + Math.pow(fh / 1200, 2));
          smp += base * lp * Math.sin(h * phase);
        }
      }
      out[i] += smp * env;
    }
  }

  // normalize
  let peak = 0;
  for (let i = 0; i < N; i++) peak = Math.max(peak, Math.abs(out[i]));
  const norm = peak > 0 ? 0.5 / peak : 1;
  for (let i = 0; i < N; i++) out[i] *= norm;

  // breath noise in the gaps between phrases (~20 dB down), tiny global floor
  let lpn = 0, seed = 1234567;
  const rand = () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x3fffffff - 1; };
  const mask = new Uint8Array(N);
  for (const r of regions) {
    const i0 = Math.max(0, Math.floor((r.t0 - 0.01) * SR));
    const i1 = Math.min(N - 1, Math.ceil((r.t1 + 0.01) * SR));
    for (let i = i0; i <= i1; i++) mask[i] = 1;
  }
  for (let i = 0; i < N; i++) {
    const w = rand();
    lpn = lpn * 0.9 + w * 0.1;
    if (!mask[i]) out[i] += lpn * 0.05;
    out[i] += lpn * 0.004;
  }
  return out;
}

function synthHum(notes, bpm, bars, opts = {}) {
  return synthVoice(notes, bpm, bars, Object.assign({ formants: false, dipBottom: 0.32 }, opts));
}
function synthSung(notes, bpm, bars, opts = {}) {
  return synthVoice(notes, bpm, bars, Object.assign({ formants: true, vibCents: 30, dipBottom: 0.40 }, opts));
}

/** 16-bit PCM mono WAV at 48 kHz, with leadSec of silence prepended. */
function toWav(f32, leadSec) {
  const lead = Math.round(leadSec * SR);
  const n = lead + f32.length;
  const buf = Buffer.alloc(44 + n * 2);
  buf.write('RIFF', 0); buf.writeUInt32LE(36 + n * 2, 4); buf.write('WAVE', 8);
  buf.write('fmt ', 12); buf.writeUInt32LE(16, 16); buf.writeUInt16LE(1, 20);
  buf.writeUInt16LE(1, 22); buf.writeUInt32LE(SR, 24);
  buf.writeUInt32LE(SR * 2, 28); buf.writeUInt16LE(2, 32); buf.writeUInt16LE(16, 34);
  buf.write('data', 36); buf.writeUInt32LE(n * 2, 40);
  for (let i = 0; i < f32.length; i++) {
    const v = Math.max(-1, Math.min(1, f32[i]));
    buf.writeInt16LE(Math.round(v * 32767), 44 + (lead + i) * 2);
  }
  return buf;
}

/* Small valid WAV (decaying sine) standing in for soundfont mp3 responses. */
function tinySampleWav(freq = 440, sec = 0.4, sr = 16000) {
  const n = Math.round(sec * sr);
  const buf = Buffer.alloc(44 + n * 2);
  buf.write('RIFF', 0); buf.writeUInt32LE(36 + n * 2, 4); buf.write('WAVE', 8);
  buf.write('fmt ', 12); buf.writeUInt32LE(16, 16); buf.writeUInt16LE(1, 20);
  buf.writeUInt16LE(1, 22); buf.writeUInt32LE(sr, 24);
  buf.writeUInt32LE(sr * 2, 28); buf.writeUInt16LE(2, 32); buf.writeUInt16LE(16, 34);
  buf.write('data', 36); buf.writeUInt32LE(n * 2, 40);
  for (let i = 0; i < n; i++) {
    const t = i / sr;
    const v = Math.sin(2 * Math.PI * freq * t) * Math.exp(-4 * t) * 0.6;
    buf.writeInt16LE(Math.round(v * 32767), 44 + i * 2);
  }
  return buf;
}

module.exports = { SR, synthVoice, synthHum, synthSung, toWav, tinySampleWav, midiToFreq };
