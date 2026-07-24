'use strict';

const fs = require('fs');
const path = require('path');
const { pathToFileURL } = require('url');
const { chromium } = require('playwright-core');
const { tinySampleWav } = require('./hum-gen');

const ROOT = path.resolve(__dirname, '..');
const APP = pathToFileURL(path.join(ROOT, 'index.html')).href;
const CHROME = process.env.CHROME_PATH || [
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/Applications/Chromium.app/Contents/MacOS/Chromium',
  '/usr/bin/google-chrome',
  '/usr/bin/chromium',
].find(fs.existsSync);

if (!CHROME) {
  throw new Error('Chrome/Chromium not found. Set CHROME_PATH to the browser executable.');
}

function correctedNotePoint(targetRef = null) {
  const note = HTS.state.notes.find(candidate => {
    const vocal = HTS.state.vnotes[candidate.ref];
    if (targetRef !== null) return candidate.ref === targetRef;
    return vocal && vocal.movedCents > 40 && !vocal.override;
  });
  if (!note) return null;
  const canvas = document.getElementById('roll');
  canvas.scrollIntoView({ block: 'center' });
  const rect = canvas.getBoundingClientRect();
  const notes = HTS.state.notes;
  let lo = Math.min(...notes.map(candidate => candidate.midi)) - 2;
  let hi = Math.max(...notes.map(candidate => candidate.midi)) + 2;
  if (hi - lo < 12) {
    const pad = Math.ceil((12 - (hi - lo)) / 2);
    lo -= pad;
    hi += pad;
  }
  const rowHeight = canvas.height / (hi - lo + 1);
  const columnWidth = canvas.width / (HTS.state.bars * 4);
  const x = (note.start + Math.min(0.4, note.dur / 2)) * columnWidth;
  const y = canvas.height - (note.midi - lo + 0.5) * rowHeight;
  return {
    ref: note.ref,
    x: rect.left + x * rect.width / canvas.width,
    y: rect.top + y * rect.height / canvas.height,
  };
}

(async () => {
  const browser = await chromium.launch({
    executablePath: CHROME,
    args: ['--no-sandbox', '--autoplay-policy=no-user-gesture-required'],
  });
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await context.newPage();
  const consoleErrors = [];
  const pageErrors = [];
  const failedRequests = [];

  page.on('console', message => {
    if (message.type() === 'error') consoleErrors.push(message.text());
  });
  page.on('pageerror', error => pageErrors.push(String(error)));
  page.on('requestfailed', request => {
    failedRequests.push(`${request.url()} :: ${request.failure()?.errorText || 'unknown'}`);
  });

  const vexflow = fs.readFileSync(require.resolve('vexflow'), 'utf8');
  await page.route('**/vexflow@4.2.2/build/cjs/vexflow.js', route =>
    route.fulfill({ status: 200, contentType: 'application/javascript', body: vexflow }));
  await page.route('**/midi-js-soundfonts@gh-pages/FluidR3_GM/**', route =>
    route.fulfill({
      status: 200,
      contentType: 'audio/mpeg',
      body: tinySampleWav(330 + Math.random() * 180),
    }));

  await page.goto(APP, { waitUntil: 'load' });
  await page.waitForTimeout(400);

  const results = {};
  results.branding = await page.evaluate(() =>
    document.title === 'DreamTone — Prototype' &&
    document.getElementById('prodTitle').textContent === 'DreamTone.' &&
    document.getElementById('prodTagline').textContent ===
      'Hum it. See it. Hear it. Keep it.');
  results.initialState = await page.evaluate(() =>
    document.getElementById('reviewBody').style.display === 'none' &&
    document.getElementById('btnMidi').disabled &&
    document.getElementById('evidencePanel').hidden);

  await page.click('#btnDemo');
  await page.waitForFunction(() => HTS.state.haveData && HTS.state.sourceType === 'Synthetic demo');
  await page.waitForTimeout(900);

  const firstFixture = await page.evaluate(() => ({
    notes: HTS.state.vnotes.map(note => ({
      start: note.start,
      dur: note.dur,
      midiF: note.midiF,
      chroma: note.chroma,
      intent: note.intent,
      movedCents: note.movedCents,
    })),
    source: HTS.state.sourceType,
    corrections: HTS.state.vnotes.filter(note => note.movedCents > 40 && !note.override).length,
    disclosure: document.getElementById('sourceDisclosure').textContent,
    reviewVisible: document.getElementById('reviewBody').style.display !== 'none',
    staff: Boolean(document.querySelector('#staff svg')),
    addChordsVisible: document.getElementById('btnAddChords').style.display !== 'none',
    autoplaySolo:
      document.getElementById('btnPlay').textContent.includes('Stop') &&
      HTS.state.chordsOn === false,
  }));
  results.syntheticDisclosure =
    firstFixture.source === 'Synthetic demo' &&
    firstFixture.disclosure.includes('SYNTHETIC') &&
    firstFixture.disclosure.includes('not model-performance or real-user evidence');
  results.correctionFixture = firstFixture.corrections === 2;
  results.reviewPath =
    firstFixture.notes.length === 17 &&
    firstFixture.reviewVisible &&
    firstFixture.staff &&
    firstFixture.addChordsVisible &&
    firstFixture.autoplaySolo;

  if (await page.locator('#btnPlay').textContent().then(text => text.includes('Stop'))) {
    await page.click('#btnPlay');
  }
  await page.click('#btnDemo');
  await page.waitForTimeout(500);
  const secondFixture = await page.evaluate(() => HTS.state.vnotes.map(note => ({
    start: note.start,
    dur: note.dur,
    midiF: note.midiF,
    chroma: note.chroma,
    intent: note.intent,
    movedCents: note.movedCents,
  })));
  results.seededFixture =
    JSON.stringify(firstFixture.notes) === JSON.stringify(secondFixture);

  if (await page.locator('#btnPlay').textContent().then(text => text.includes('Stop'))) {
    await page.click('#btnPlay');
  }
  await page.click('#pmSang');
  const literal = await page.evaluate(() => ({
    mode: HTS.state.pitchMode,
    differs: HTS.state.rawNotes.some((note, index) =>
      note.midi !== HTS.state.vnotes[index].intent),
    pressed: document.getElementById('pmSang').getAttribute('aria-pressed'),
  }));
  await page.click('#pmMeant');
  const corrected = await page.evaluate(() => ({
    mode: HTS.state.pitchMode,
    allIntent: HTS.state.rawNotes.every((note, index) =>
      note.midi === HTS.state.vnotes[index].intent),
    pressed: document.getElementById('pmMeant').getAttribute('aria-pressed'),
  }));
  results.pitchComparison =
    literal.mode === 'sang' && literal.differs && literal.pressed === 'true' &&
    corrected.mode === 'meant' && corrected.allIntent && corrected.pressed === 'true';

  const firstPoint = await page.evaluate(correctedNotePoint);
  if (firstPoint) {
    await page.mouse.click(firstPoint.x, firstPoint.y);
    await page.waitForTimeout(350);
  }
  const reverted = firstPoint && await page.evaluate(ref => {
    const vocal = HTS.state.vnotes[ref];
    return {
      override: vocal.override,
      shown: HTS.state.rawNotes[ref].midi,
      chroma: vocal.chroma,
      toast: document.getElementById('toast').textContent,
    };
  }, firstPoint.ref);
  const secondPoint = await page.evaluate(correctedNotePoint, firstPoint && firstPoint.ref);
  if (secondPoint) {
    await page.mouse.click(secondPoint.x, secondPoint.y);
    await page.waitForTimeout(350);
  }
  const reapplied = firstPoint && await page.evaluate(ref => {
    const vocal = HTS.state.vnotes[ref];
    return {
      override: vocal.override,
      shown: HTS.state.rawNotes[ref].midi,
      intent: vocal.intent,
    };
  }, firstPoint.ref);
  results.reversibleCorrection =
    Boolean(reverted) && reverted.override && reverted.shown === reverted.chroma &&
    /reverted to as-sung/i.test(reverted.toast) &&
    Boolean(reapplied) && !reapplied.override && reapplied.shown === reapplied.intent;

  const initialStyle = await page.textContent('#styleName');
  await page.click('#btnReharm');
  const nextStyle = await page.textContent('#styleName');
  results.reharmonize = initialStyle !== nextStyle && nextStyle.length > 0;

  await page.click('#btnAddChords');
  await page.waitForTimeout(700);
  results.addChords = await page.evaluate(() =>
    HTS.state.chordsOn &&
    document.getElementById('btnAddChords').style.display === 'none' &&
    document.getElementById('btnPlay').textContent.includes('Stop'));
  if (await page.locator('#btnPlay').textContent().then(text => text.includes('Stop'))) {
    await page.click('#btnPlay');
  }

  results.exports = await page.evaluate(() => {
    const full = HTS.buildMidiBytes(false);
    const melody = HTS.buildMidiBytes(true);
    const xml = HTS.buildMusicXML();
    const signature = bytes => String.fromCharCode(...bytes.slice(0, 4));
    const trackCount = bytes => {
      let count = 0;
      for (let i = 0; i < bytes.length - 3; i++) {
        if (String.fromCharCode(...bytes.slice(i, i + 4)) === 'MTrk') count++;
      }
      return count;
    };
    return signature(full) === 'MThd' && trackCount(full) === 2 &&
      signature(melody) === 'MThd' && trackCount(melody) === 1 &&
      xml.includes('<score-partwise') && xml.includes('<part id="P1">') &&
      !document.getElementById('btnMidi').disabled &&
      !document.getElementById('btnMidiMel').disabled &&
      !document.getElementById('btnXml').disabled;
  });

  results.instrumentChoices = await page.evaluate(() => {
    const labels = [...document.querySelectorAll('#selMelInstr option')].map(option => option.textContent);
    return labels.includes('Grand Piano') && labels.includes('Rhodes') &&
      !labels.some(label => /Kurzweil/i.test(label));
  });

  await page.click('#evidenceBtn');
  results.evidenceLens = await page.evaluate(() =>
    !document.getElementById('evidencePanel').hidden &&
    document.getElementById('evidencePanel').getAttribute('aria-hidden') === 'false' &&
    document.getElementById('evSource').textContent === 'Synthetic demo' &&
    document.getElementById('evCorrections').textContent === '2' &&
    document.getElementById('evEvents').children.length > 0);
  await page.keyboard.press('Escape');
  results.evidenceCloses = await page.evaluate(() =>
    document.getElementById('evidencePanel').hidden &&
    document.getElementById('evidencePanel').getAttribute('aria-hidden') === 'true');

  const responsive = {};
  for (const [name, width, height] of [
    ['mobile', 390, 844],
    ['tablet', 768, 1024],
    ['desktop', 1440, 900],
  ]) {
    await page.setViewportSize({ width, height });
    responsive[name] = await page.evaluate(() =>
      document.documentElement.scrollWidth <= window.innerWidth);
  }
  results.responsive = Object.values(responsive).every(Boolean);
  results.responsiveSizes = responsive;

  results.consoleErrors = consoleErrors;
  results.pageErrors = pageErrors;
  results.failedRequests = failedRequests;

  console.log(JSON.stringify(results, null, 2));
  await browser.close();

  const required = Object.entries(results).filter(([key]) =>
    !['responsiveSizes', 'consoleErrors', 'pageErrors', 'failedRequests'].includes(key));
  const failed = required.filter(([, value]) => value !== true).map(([key]) => key);
  if (consoleErrors.length) failed.push('consoleErrors');
  if (pageErrors.length) failed.push('pageErrors');
  if (failedRequests.length) failed.push('failedRequests');
  console.log(failed.length ? `SMOKE: FAIL (${failed.join(', ')})` : 'SMOKE: PASS');
  process.exit(failed.length ? 1 : 0);
})().catch(error => {
  console.error('FATAL', error);
  process.exit(2);
});
