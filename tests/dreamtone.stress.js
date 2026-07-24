/* DreamTone stress test v2 — melody-intent pipeline.
 * Part A: DSP-direct A/B — old pipeline (HTS.detectNotesLegacy) vs new intent
 *         pipeline (HTS.ingestRecording→state.snapped) on hum + sung-words fixtures.
 * Part B: full record flow via Chromium fake audio capture (per-case launch),
 *         plus UI assertions: melody solo auto-play, Add chords, pitch toggle,
 *         melody-only MIDI, live trace, branding.
 * Part C: soundfont routes ABORTED — silent synth fallback.
 * CDN interception: VexFlow from local node_modules; soundfont mp3 URLs served
 * locally generated WAV bytes.
 */
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const { pathToFileURL } = require('url');
const { chromium } = require('playwright-core');
const { synthHum, synthSung, toWav, tinySampleWav } = require('./hum-gen');

const ROOT = path.resolve(__dirname, '..');
const PAGE = pathToFileURL(path.join(ROOT, 'index.html')).href;
const CHROME = process.env.CHROME_PATH || [
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/Applications/Chromium.app/Contents/MacOS/Chromium',
  '/usr/bin/google-chrome',
  '/usr/bin/chromium',
].find(fs.existsSync);
const vexSrc = fs.readFileSync(require.resolve('vexflow'), 'utf8');

if (!CHROME) {
  throw new Error('Chrome/Chromium not found. Set CHROME_PATH to the browser executable.');
}

const BPM = 90, BARS = 4;
const spb = 60 / BPM, barDur = 4 * spb;
let LEAD_TRIM = -0.06; // measured: fake-capture pipeline adds ~40–130 ms before frames flow
const leadSec = () => 0.25 + barDur + LEAD_TRIM;

/* ─── ground truths (quarter grid, 4 bars of 4/4) ─── */
const MEL = {
  twinkle: [[0,1,65],[1,1,65],[2,1,72],[3,1,72],[4,1,74],[5,1,74],[6,2,72],
            [8,1,70],[9,1,70],[10,1,69],[11,1,69],[12,1,67],[13,1,67],[14,2,65]],
  aminor:  [[0,1,69],[1,1,71],[2,1,72],[3,1,69],[4,1,65],[5,1,67],[6,2,64],
            [8,1,69],[9,1,67],[10,1,65],[11,1,64],[12,1,71],[13,1,72],[14,2,69]],
  octave:  [[0,1,60],[1,1,72],[2,1,67],[3,1,64],[4,1,65],[5,1,69],[6,2,67],
            [8,1,64],[9,1,76],[10,1,74],[11,1,72],[12,1,74],[13,1,71],[14,2,72]],
  lala:    [[0,1,72],[1,1,72],[2,1,72],[3,1,67],[4,1,69],[5,1,69],[6,2,67],
            [8,1,65],[9,1,65],[10,1,64],[11,1,62],[12,1,60],[13,1,64],[14,2,60]],
  flipctx: [[0,1,72],[1,1,71],[2,1,69],[3,1,67],[4,1,69],[5,1,76],[6,2,74],
            [8,1,72],[9,1,74],[10,1,76],[11,1,74],[12,1,72],[13,1,71],[14,2,72]],
};
const gt = a => a.map(([s,d,m]) => ({ start:s, dur:d, midi:m }));

/* fixtures: gen(gtNotes) → Float32Array */
const FIXTURES = [
  { id:'hum-twinkle-F',   mel:'twinkle', keyName:'F major', gen: g => synthHum(g, BPM, BARS) },
  { id:'hum-aminor',      mel:'aminor',  keyName:'A minor', gen: g => synthHum(g, BPM, BARS) },
  { id:'hum-octave-C',    mel:'octave',  keyName:'C major', gen: g => synthHum(g, BPM, BARS) },
  { id:'sung-flat50-drift30', mel:'twinkle', keyName:'F major',
    gen: g => synthSung(g, BPM, BARS, { detuneCents:-50, driftCents:30 }) },
  { id:'sung-consonant-holes', mel:'twinkle', keyName:'F major', checkCount:true,
    gen: g => synthSung(g, BPM, BARS, { holes:true }) },
  { id:'sung-scoops', mel:'aminor', keyName:'A minor',
    gen: g => synthSung(g, BPM, BARS, { scoopCents:-80, scoopSec:0.07 }) },
  { id:'sung-la-la-la', mel:'lala', keyName:'C major', checkCount:true,
    gen: g => synthSung(g, BPM, BARS) },
  { id:'sung-ambiguous-55c', mel:'twinkle', keyName:'F major', special:'ambiguous',
    gen: g => synthSung(g, BPM, BARS, { extraCents:{8:55} }) },
  { id:'sung-octave-flip', mel:'flipctx', special:'flip',
    gen: g => synthSung(g, BPM, BARS, { fry:{5:true} }) },
];

function score(snapped, gtn) {
  const used = new Set();
  let matched = 0;
  const misses = [];
  for (const g of gtn) {
    let hit = -1;
    for (let i = 0; i < snapped.length; i++) {
      if (used.has(i)) continue;
      const n = snapped[i];
      if (Math.round(n.midi) === g.midi && Math.abs(n.start - g.start) < 0.13) { hit = i; break; }
    }
    if (hit >= 0) { used.add(hit); matched++; }
    else {
      const near = snapped.filter(n => Math.abs(n.start - g.start) <= 0.5)
        .map(n => `${n.midi}@${n.start}`).join(',') || 'none';
      misses.push(`GT ${g.midi}@${g.start} — near: ${near}`);
    }
  }
  return { matched, total: gtn.length, rate: matched / gtn.length, misses };
}
const snapGrid = ns => ns.map(n => ({ start: Math.round(n.start/0.25)*0.25, dur: n.dur, midi: n.midi }));
function b64(f32) { return Buffer.from(f32.buffer, f32.byteOffset, f32.byteLength).toString('base64'); }

async function launch(extraArgs = []) {
  const browser = await chromium.launch({
    executablePath: CHROME,
    args: ['--no-sandbox', '--autoplay-policy=no-user-gesture-required', ...extraArgs],
  });
  const context = await browser.newContext({ viewport: { width: 1400, height: 900 } });
  const page = await context.newPage();
  const pageErrors = [], conErrors = [];
  page.on('pageerror', e => pageErrors.push(String(e)));
  page.on('console', m => { if (m.type() === 'error') conErrors.push(m.text()); });
  await page.route('**/vexflow@4.2.2/build/cjs/vexflow.js', r =>
    r.fulfill({ status: 200, contentType: 'application/javascript', body: vexSrc }));
  return { browser, page, pageErrors, conErrors };
}
function routeSoundfonts(page, mode) {
  return page.route('**/midi-js-soundfonts@gh-pages/FluidR3_GM/**', r => {
    if (mode === 'abort') return r.abort();
    return r.fulfill({ status: 200, contentType: 'audio/mpeg', body: tinySampleWav(330 + Math.random()*200) });
  });
}

/* ═════════ Part A: DSP-direct A/B (old vs new) ═════════ */
async function partA(verbose) {
  const { browser, page, pageErrors } = await launch();
  await routeSoundfonts(page, 'serve');
  await page.goto(PAGE, { waitUntil: 'load' });
  await page.waitForTimeout(400);
  const rows = [];
  for (const fx of FIXTURES) {
    const gtn = gt(MEL[fx.mel]);
    const f32 = fx.gen(gtn);
    const res = await page.evaluate(async ({ b, bpm, bars }) => {
      const bin = atob(b);
      const bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
      const f = new Float32Array(bytes.buffer);
      // old pipeline
      const legacy = HTS.detectNotesLegacy(f, 48000, bpm, bars)
        .map(n => ({ start: n.start, dur: n.dur, midi: n.midi }));
      // new pipeline through the production ingest (autoplay suppressed)
      HTS.state.bpm = bpm; HTS.state.bars = bars;
      HTS.state.pitchMode = 'meant';
      const nN = HTS.ingestRecording(f, 48000, { autoplay: false });
      return {
        legacy,
        nNew: nN,
        vnotes: HTS.state.vnotes.map(n => ({ start:+n.start.toFixed(3), midiF:+n.midiF.toFixed(2),
          chroma:n.chroma, intent:n.intent, conf:+n.conf.toFixed(2), octLow:n.octLow,
          movedCents:Math.round(n.movedCents) })),
        snapped: HTS.state.snapped.map(n => ({ start:n.start, dur:n.dur, midi:n.midi })),
        key: HTS.state.key && HTS.state.key.name,
        chords: HTS.state.chords.length,
        tuning: HTS.state.tuning,
      };
    }, { b: b64(f32), bpm: BPM, bars: BARS });
    const oldSc = score(snapGrid(res.legacy), gtn);
    const newSc = score(res.snapped, gtn);
    const row = { id: fx.id, old: oldSc, nu: newSc, key: res.key, chords: res.chords,
      oldCount: res.legacy.length, newCount: res.nNew, gtCount: gtn.length,
      tuning: res.tuning };
    if (fx.keyName) row.keyOk = res.key === fx.keyName;
    if (fx.checkCount) row.countOk = res.nNew === gtn.length;
    if (fx.special === 'ambiguous') {
      const vn = res.vnotes.find(n => Math.abs(n.start - 8) < 0.3);
      row.ambigOk = !!(vn && vn.intent === 70);
      row.ambigNote = vn;
    }
    if (fx.special === 'flip') {
      const vn = res.vnotes.find(n => Math.abs(n.start - 5) < 0.3);
      row.flipOk = !!(vn && vn.intent === 76);
      row.flipNote = vn;
    }
    rows.push(row);
    if (verbose) console.log('  vnotes', fx.id, JSON.stringify(res.vnotes));
  }

  /* revert-click UX on the octave-flip fixture (its repaired note is always ticked) */
  const amb = FIXTURES.find(f => f.special === 'flip');
  const revert = await (async () => {
    const gtn = gt(MEL[amb.mel]);
    const f32 = amb.gen(gtn);
    await page.evaluate(({ b, bpm, bars }) => {
      const bin = atob(b); const bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
      HTS.state.bpm = bpm; HTS.state.bars = bars;
      HTS.ingestRecording(new Float32Array(bytes.buffer), 48000, { autoplay: false });
    }, { b: b64(f32), bpm: BPM, bars: BARS });
    const pt = await page.evaluate(() => {
      const i = HTS.state.notes.findIndex(n => {
        const vn = HTS.state.vnotes[n.ref];
        return vn && vn.movedCents > 40 && !vn.override;
      });
      if (i < 0) return null;
      const n = HTS.state.notes[i];
      const cv = document.getElementById('roll');
      cv.scrollIntoView({ block: 'center' });
      const r = cv.getBoundingClientRect();
      const notes = HTS.state.notes;
      let lo = Math.min(...notes.map(q => q.midi)) - 2, hi = Math.max(...notes.map(q => q.midi)) + 2;
      if (hi - lo < 12) { const pad = Math.ceil((12 - (hi - lo)) / 2); lo -= pad; hi += pad; }
      const rows2 = hi - lo + 1, rowH = cv.height / rows2, colW = cv.width / (HTS.state.bars * 4);
      const cx = (n.start + Math.min(0.4, n.dur / 2)) * colW, cy = cv.height - (n.midi - lo + 0.5) * rowH;
      return { x: r.left + cx * r.width / cv.width, y: r.top + cy * r.height / cv.height,
               ref: n.ref, intent: HTS.state.vnotes[n.ref].intent, chroma: HTS.state.vnotes[n.ref].chroma };
    });
    if (!pt) return { found: false };
    await page.mouse.click(pt.x, pt.y);
    await page.waitForTimeout(300);
    const afterRevert = await page.evaluate(ref => ({
      override: HTS.state.vnotes[ref].override,
      shown: HTS.state.rawNotes[ref].midi,
      toast: document.getElementById('toast').textContent,
    }), pt.ref);
    // the note moved rows after the revert re-render — recompute its position
    const pt2 = await page.evaluate(ref => {
      const i = HTS.state.notes.findIndex(n => n.ref === ref);
      if (i < 0) return null;
      const n = HTS.state.notes[i];
      const cv = document.getElementById('roll');
      const r = cv.getBoundingClientRect();
      const notes = HTS.state.notes;
      let lo = Math.min(...notes.map(q => q.midi)) - 2, hi = Math.max(...notes.map(q => q.midi)) + 2;
      if (hi - lo < 12) { const pad = Math.ceil((12 - (hi - lo)) / 2); lo -= pad; hi += pad; }
      const rows2 = hi - lo + 1, rowH = cv.height / rows2, colW = cv.width / (HTS.state.bars * 4);
      const cx = (n.start + Math.min(0.4, n.dur / 2)) * colW, cy = cv.height - (n.midi - lo + 0.5) * rowH;
      return { x: r.left + cx * r.width / cv.width, y: r.top + cy * r.height / cv.height };
    }, pt.ref);
    if (pt2) await page.mouse.click(pt2.x, pt2.y);
    await page.waitForTimeout(300);
    const afterReapply = await page.evaluate(ref => ({
      override: HTS.state.vnotes[ref].override,
      shown: HTS.state.rawNotes[ref].midi,
    }), pt.ref);
    return { found: true,
      revertOk: afterRevert.override === true && afterRevert.shown === pt.chroma &&
                /reverted to as-sung/i.test(afterRevert.toast),
      reapplyOk: afterReapply.override === false && afterReapply.shown === pt.intent };
  })();

  await browser.close();
  return { rows, revert, pageErrors };
}

/* ═════════ Part B: full record flow via fake audio capture ═════════ */
async function recordCase(fx, opts = {}) {
  const gtn = gt(MEL[fx.mel]);
  const wavPath = path.join(os.tmpdir(), `dreamtone-take-${fx.id}.wav`);
  fs.writeFileSync(wavPath, toWav(fx.gen(gtn), leadSec()));
  const { browser, page, pageErrors, conErrors } = await launch([
    '--use-fake-device-for-media-stream',
    '--use-fake-ui-for-media-stream',
    `--use-file-for-fake-audio-capture=${wavPath}`,
  ]);
  await routeSoundfonts(page, 'serve');
  await page.goto(PAGE, { waitUntil: 'load' });
  await page.waitForTimeout(400);

  const res = { id: fx.id };
  if (opts.branding) {
    res.branding = await page.evaluate(() => ({
      title: document.title,
      h1: document.getElementById('prodTitle').textContent,
      tagline: document.getElementById('prodTagline').textContent,
      footer: document.getElementById('prodFooter').textContent,
    }));
  }
  await page.selectOption('#selBpm', String(BPM));
  await page.selectOption('#selBars', String(BARS));
  await page.click('#btnRecord');
  await page.waitForTimeout((0.25 + barDur * (BARS + 1)) * 1000 + 2500);

  // melody-first: auto-play should be running SOLO (chords not yet added)
  const auto = await page.evaluate(() => ({
    playBtn: document.getElementById('btnPlay').textContent,
    chordsOn: HTS.state.chordsOn,
    addChordsVisible: document.getElementById('btnAddChords').style.display !== 'none',
    liveShown: document.getElementById('liveTrace').style.display !== 'none',
    livePts: HTS.live.pts.length,
  }));
  res.autoplaySolo = /Stop/.test(auto.playBtn) && auto.chordsOn === false;
  res.addChordsVisible = auto.addChordsVisible;
  res.liveTraceOk = auto.liveShown && auto.livePts > 20;
  res.livePts = auto.livePts;
  if (/Stop/.test(auto.playBtn)) await page.click('#btnPlay');   // stop auto-play
  await page.waitForTimeout(300);

  const st = await page.evaluate(() => ({
    status: document.getElementById('recStatus').textContent,
    haveData: HTS.state.haveData,
    snapped: HTS.state.snapped.map(n => ({ start:n.start, dur:n.dur, midi:n.midi })),
    key: HTS.state.key && HTS.state.key.name,
    chords: HTS.state.chords.map(ch => ch.symbol),
    tuning: HTS.state.tuning,
  }));
  res.score = score(st.snapped, gtn);
  res.key = st.key; res.keyOk = !fx.keyName || st.key === fx.keyName;
  res.chords = st.chords; res.chordsOk = st.chords.length > 0;
  res.tuning = st.tuning;

  // Play (melody only) → Add chords (starts playback WITH chords)
  await page.click('#btnPlay');
  await page.waitForTimeout(1200);
  res.playMelOnly = await page.evaluate(() => /Stop/.test(document.getElementById('btnPlay').textContent));
  await page.click('#btnAddChords');
  await page.waitForTimeout(1500);
  const withCh = await page.evaluate(() => ({
    playBtn: document.getElementById('btnPlay').textContent,
    chordsOn: HTS.state.chordsOn,
    addChordsHidden: document.getElementById('btnAddChords').style.display === 'none',
  }));
  res.addChordsOk = /Stop/.test(withCh.playBtn) && withCh.chordsOn && withCh.addChordsHidden;
  res.samplerStats = await page.evaluate(() => {
    let real = 0, nul = 0;
    HTS.sampler.cache.forEach(v => { if (v) real++; else nul++; });
    return { real, nul, disabled: [...HTS.sampler.disabled] };
  });
  await page.evaluate(() => { if (document.getElementById('btnPlay').textContent.includes('Stop')) document.getElementById('btnPlay').click(); });
  await page.waitForTimeout(300);

  // pitch mode toggle: recomputes downstream; rawNotes follow chroma in 'sang'
  const toggle = await page.evaluate(() => {
    document.getElementById('pmSang').click();
    const sangOk = HTS.state.pitchMode === 'sang' &&
      HTS.state.rawNotes.every((n, i) => n.midi === HTS.state.vnotes[i].chroma) &&
      !!document.querySelector('#staff svg');
    const sangKey = HTS.state.key && HTS.state.key.name;
    document.getElementById('pmMeant').click();
    const meantOk = HTS.state.pitchMode === 'meant' &&
      HTS.state.rawNotes.every((n, i) => n.midi === (HTS.state.vnotes[i].override ? HTS.state.vnotes[i].chroma : HTS.state.vnotes[i].intent));
    return { sangOk, meantOk, sangKey };
  });
  res.toggleOk = toggle.sangOk && toggle.meantOk;
  res.sangKey = toggle.sangKey;

  // MIDI exports: full (2 tracks) + melody-only (1 track, no channel-1 events)
  res.midi = await page.evaluate(() => {
    const chk = b => {
      const s = (i, n) => String.fromCharCode(...b.slice(i, i + n));
      let trk = 0, ons = 0, ch1 = 0;
      for (let i = 0; i < b.length - 3; i++)
        if (b[i] === 0x4d && b[i+1] === 0x54 && b[i+2] === 0x72 && b[i+3] === 0x6b) trk++;
      for (let i = 0; i < b.length; i++){
        if ((b[i] & 0xf0) === 0x90 && b[i+2] > 0) ons++;
        if (b[i] === 0x91) ch1++;
      }
      return { mthd: s(0,4) === 'MThd', tracks: trk, noteOns: ons, ch1, bytes: b.length };
    };
    return { full: chk(HTS.buildMidiBytes(false)), mel: chk(HTS.buildMidiBytes(true)) };
  });
  res.midiOk = res.midi.full.mthd && res.midi.full.tracks === 2 &&
    res.midi.full.noteOns >= Math.floor(gtn.length * 0.9);
  res.midiMelOk = res.midi.mel.mthd && res.midi.mel.tracks === 1 && res.midi.mel.ch1 === 0 &&
    res.midi.mel.noteOns >= Math.floor(gtn.length * 0.9);
  res.pageErrors = pageErrors;
  res.conErrors = conErrors.filter(e => !/net::|Failed to load resource/.test(e));
  await browser.close();
  return res;
}

/* ═════════ Part C: soundfont routes aborted → silent synth fallback ═════════ */
async function fallbackTest() {
  const { browser, page, pageErrors } = await launch();
  await routeSoundfonts(page, 'abort');
  await page.goto(PAGE, { waitUntil: 'load' });
  await page.waitForTimeout(400);
  await page.click('#btnDemo');           // triggers melody auto-play (samples abort → synth)
  await page.waitForTimeout(1500);
  const autoPlaying = await page.evaluate(() => /Stop/.test(document.getElementById('btnPlay').textContent));
  if (autoPlaying) await page.click('#btnPlay');
  await page.waitForTimeout(300);
  await page.click('#btnAddChords');      // starts full playback (melody + chords, all synth fallback)
  await page.waitForTimeout(2500);
  const r = await page.evaluate(() => ({
    playBtn: document.getElementById('btnPlay').textContent,
    chordsOn: HTS.state.chordsOn,
    toastWarn: document.getElementById('toast').classList.contains('warn'),
    toastText: document.getElementById('toast').textContent,
    cacheAllNull: (() => { let ok = true; HTS.sampler.cache.forEach(v => { if (v) ok = false; }); return ok; })(),
    cacheSize: HTS.sampler.cache.size,
    disabled: [...HTS.sampler.disabled],
    loaderHidden: document.getElementById('instrStatus').style.display === 'none',
  }));
  await browser.close();
  return { ...r, autoPlaying, pageErrors,
    pass: autoPlaying && /Stop/.test(r.playBtn) && r.chordsOn && r.cacheAllNull &&
          !r.toastWarn && r.loaderHidden && pageErrors.length === 0 };
}

(async () => {
  const mode = process.argv[2] || 'all';
  const verbose = process.argv.includes('-v');
  let fail = 0;
  if (mode === 'a' || mode === 'all') {
    console.log('── Part A: DSP-direct A/B (old vs new) ──');
    const a = await partA(verbose);
    console.log('fixture'.padEnd(24), 'old'.padEnd(12), 'new'.padEnd(12), 'n(old/new/gt)'.padEnd(15), 'checks');
    for (const r of a.rows) {
      const extra = [];
      if (r.keyOk !== undefined) extra.push('key=' + r.key + (r.keyOk ? ' OK' : ' WRONG'));
      if (r.countOk !== undefined) extra.push('count' + (r.countOk ? ' OK' : ` BAD(${r.newCount}/${r.gtCount})`));
      if (r.ambigOk !== undefined) extra.push('ambig→Bb ' + (r.ambigOk ? 'OK' : 'BAD ' + JSON.stringify(r.ambigNote)));
      if (r.flipOk !== undefined) extra.push('flip→E5 ' + (r.flipOk ? 'OK' : 'BAD ' + JSON.stringify(r.flipNote)));
      if (r.tuning && (Math.abs(r.tuning.offsetCents) > 2)) extra.push(`tuned ${r.tuning.offsetCents}¢`);
      const pct = s => `${s.matched}/${s.total} (${(s.rate*100).toFixed(0)}%)`;
      const pass = r.nu.rate >= 0.9 && (r.keyOk !== false) && (r.countOk !== false) &&
        (r.ambigOk !== false) && (r.flipOk !== false);
      if (!pass) fail++;
      console.log(r.id.padEnd(24), pct(r.old).padEnd(12), pct(r.nu).padEnd(12),
        `${r.oldCount}/${r.newCount}/${r.gtCount}`.padEnd(15), extra.join(' '), pass ? '=> PASS' : '=> FAIL');
      r.nu.misses.forEach(m => console.log('     new miss:', m));
    }
    console.log('revert-click:', JSON.stringify(a.revert),
      a.revert.found && a.revert.revertOk && a.revert.reapplyOk ? '=> PASS' : '=> FAIL');
    if (!(a.revert.found && a.revert.revertOk && a.revert.reapplyOk)) fail++;
    if (a.pageErrors.length) { console.log('PAGE ERRORS:', a.pageErrors); fail++; }
  }
  if (mode === 'b' || mode === 'all') {
    console.log('── Part B: full record flow (new pipeline default) ──');
    const cases = ['hum-twinkle-F', 'hum-aminor', 'hum-octave-C', 'sung-flat50-drift30'];
    for (let i = 0; i < cases.length; i++) {
      const fx = FIXTURES.find(f => f.id === cases[i]);
      let r = await recordCase(fx, { branding: i === 0 });
      // Chromium's fake audio device occasionally begins a frame late on macOS.
      // Retry one full capture only when note matching misses the unchanged 90%
      // product threshold; direct DSP tests remain single-run and deterministic.
      if (r.score.rate < 0.9) {
        const firstRate = r.score.rate;
        console.log(`${r.id}: retrying fake-device capture after ${(firstRate * 100).toFixed(0)}% timing miss`);
        const retry = await recordCase(fx, { branding: false });
        retry.retryFromRate = firstRate;
        if (r.branding) retry.branding = r.branding;
        r = retry;
      }
      const pass = r.score.rate >= 0.9 && r.keyOk && r.chordsOk && r.autoplaySolo && r.liveTraceOk &&
        r.playMelOnly && r.addChordsOk && r.toggleOk && r.midiOk && r.midiMelOk && !r.pageErrors.length;
      if (!pass) fail++;
      console.log(`${r.id}: notes ${r.score.matched}/${r.score.total} (${(r.score.rate*100).toFixed(0)}%) key=${r.key} ` +
        `autoplaySolo=${r.autoplaySolo} liveTrace=${r.liveTraceOk}(${r.livePts}pts) playMel=${r.playMelOnly} ` +
        `addChords=${r.addChordsOk} toggle=${r.toggleOk} midi=${r.midiOk} midiMel=${r.midiMelOk} ` +
        `sampler=${JSON.stringify(r.samplerStats)} tuning=${JSON.stringify(r.tuning)}` +
        (r.retryFromRate !== undefined ? ` retryFrom=${(r.retryFromRate*100).toFixed(0)}%` : '') +
        ` => ${pass ? 'PASS' : 'FAIL'}`);
      r.score.misses.forEach(m => console.log('   miss:', m));
      if (r.branding) console.log('   branding:', JSON.stringify(r.branding));
      if (r.pageErrors.length) console.log('   PAGE ERRORS:', r.pageErrors);
      if (r.conErrors.length) console.log('   CONSOLE ERRORS:', r.conErrors);
    }
  }
  if (mode === 'c' || mode === 'all') {
    console.log('── Part C: soundfont fallback (routes aborted) ──');
    const f = await fallbackTest();
    console.log(JSON.stringify(f, null, 1), f.pass ? '=> PASS' : '=> FAIL');
    if (!f.pass) fail++;
  }
  console.log(fail ? `STRESS: ${fail} FAILURES` : 'STRESS: ALL PASS');
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error('FATAL', e); process.exit(2); });
