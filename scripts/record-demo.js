'use strict';

const fs = require('fs');
const path = require('path');
const { pathToFileURL } = require('url');
const { chromium } = require('../tests/node_modules/playwright-core');
const { tinySampleWav } = require('../tests/hum-gen');

const ROOT = path.resolve(__dirname, '..');
const APP = pathToFileURL(path.join(ROOT, 'index.html')).href;
const OUTPUT = path.join(ROOT, 'media', 'working');
const CHROME = process.env.CHROME_PATH || [
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/Applications/Chromium.app/Contents/MacOS/Chromium',
  '/usr/bin/google-chrome',
  '/usr/bin/chromium',
].find(fs.existsSync);

if (!CHROME) {
  throw new Error('Chrome/Chromium not found. Set CHROME_PATH to the browser executable.');
}

fs.mkdirSync(OUTPUT, { recursive: true });
const pause = milliseconds => new Promise(resolve => setTimeout(resolve, milliseconds));

async function installPresentationLayer(page) {
  await page.addStyleTag({ content: `
    #demo-cursor {
      position: fixed;
      z-index: 999999;
      width: 34px;
      height: 34px;
      border: 3px solid #ffffff;
      border-radius: 50%;
      box-shadow: 0 0 0 7px rgba(126, 92, 255, .32), 0 8px 24px rgba(0, 0, 0, .35);
      pointer-events: none;
      opacity: 0;
      transform: translate(-50%, -50%) scale(.75);
      transition: left .45s ease, top .45s ease, opacity .2s ease, transform .2s ease;
    }
    #demo-title-card, #demo-end-card {
      position: fixed;
      z-index: 999998;
      left: 28px;
      bottom: 26px;
      max-width: 620px;
      padding: 16px 20px;
      border: 1px solid rgba(255,255,255,.18);
      border-radius: 16px;
      color: #f4f6ff;
      background: rgba(15, 11, 29, .93);
      box-shadow: 0 18px 48px rgba(0,0,0,.35);
      font: 600 18px/1.35 Inter, ui-sans-serif, system-ui, sans-serif;
    }
    #demo-title-card small, #demo-end-card small {
      display: block;
      margin-top: 4px;
      color: #c0b5e8;
      font-size: 13px;
      font-weight: 500;
    }
    #demo-end-card {
      left: 50%;
      bottom: 50%;
      width: min(720px, calc(100vw - 80px));
      max-width: none;
      padding: 28px 34px;
      text-align: center;
      transform: translate(-50%, 50%);
      font-size: 28px;
    }
  ` });
  await page.evaluate(() => {
    const cursor = document.createElement('div');
    cursor.id = 'demo-cursor';
    document.body.appendChild(cursor);
    const card = document.createElement('div');
    card.id = 'demo-title-card';
    card.innerHTML = 'DreamTone <small>Reversible hum-to-melody creator-AI prototype</small>';
    document.body.appendChild(card);
  });
}

async function spotlight(page, selector) {
  await page.locator(selector).scrollIntoViewIfNeeded();
  const box = await page.locator(selector).boundingBox();
  if (!box) throw new Error(`Could not locate ${selector}`);
  await page.evaluate(({ x, y }) => {
    const cursor = document.getElementById('demo-cursor');
    cursor.style.left = `${x}px`;
    cursor.style.top = `${y}px`;
    cursor.style.opacity = '1';
    cursor.style.transform = 'translate(-50%, -50%) scale(1)';
  }, { x: box.x + box.width / 2, y: box.y + box.height / 2 });
  await pause(650);
}

async function clickWithSpotlight(page, selector) {
  await spotlight(page, selector);
  await page.click(selector);
  await pause(500);
}

async function correctedNote(page, targetRef = null) {
  return page.evaluate(ref => {
    const note = HTS.state.notes.find(candidate => {
      const vocal = HTS.state.vnotes[candidate.ref];
      if (ref !== null) return candidate.ref === ref;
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
  }, targetRef);
}

(async () => {
  const browser = await chromium.launch({
    executablePath: CHROME,
    args: ['--no-sandbox', '--autoplay-policy=no-user-gesture-required'],
  });
  const context = await browser.newContext({
    viewport: { width: 1600, height: 900 },
    recordVideo: { dir: OUTPUT, size: { width: 1600, height: 900 } },
  });
  const page = await context.newPage();
  const video = page.video();

  const vexSrc = fs.readFileSync(require.resolve('../tests/node_modules/vexflow'), 'utf8');
  await page.route('**/vexflow@4.2.2/build/cjs/vexflow.js', route =>
    route.fulfill({ status: 200, contentType: 'application/javascript', body: vexSrc }));
  await page.route('**/midi-js-soundfonts@gh-pages/FluidR3_GM/**', route =>
    route.fulfill({
      status: 200,
      contentType: 'audio/mpeg',
      body: tinySampleWav(392),
    }));

  await page.goto(APP, { waitUntil: 'load' });
  await installPresentationLayer(page);
  await pause(4500);
  await page.evaluate(() => document.getElementById('demo-title-card').remove());

  await clickWithSpotlight(page, '#btnDemo');
  await page.waitForFunction(() => window.HTS && HTS.state.haveData);
  await pause(7500);
  if ((await page.textContent('#btnPlay')).includes('Stop')) {
    await clickWithSpotlight(page, '#btnPlay');
  }

  await clickWithSpotlight(page, '#pmSang');
  await pause(3500);
  await clickWithSpotlight(page, '#pmMeant');
  await pause(3500);

  const first = await correctedNote(page);
  if (first) {
    await page.evaluate(({ x, y }) => {
      const cursor = document.getElementById('demo-cursor');
      cursor.style.left = `${x}px`;
      cursor.style.top = `${y}px`;
      cursor.style.opacity = '1';
    }, first);
    await pause(650);
    await page.mouse.click(first.x, first.y);
    await pause(3900);
    const second = await correctedNote(page, first.ref);
    await page.mouse.click(second.x, second.y);
  }
  await pause(3300);

  await clickWithSpotlight(page, '#btnAddChords');
  await pause(6500);
  if ((await page.textContent('#btnPlay')).includes('Stop')) {
    await clickWithSpotlight(page, '#btnPlay');
  }
  await page.selectOption('#selMelInstr', 'rhodes');
  await pause(2200);
  await clickWithSpotlight(page, '#btnReharm');
  await pause(5200);

  await page.locator('#step3').scrollIntoViewIfNeeded();
  await pause(4800);
  await clickWithSpotlight(page, '#evidenceBtn');
  await pause(7800);
  await clickWithSpotlight(page, '#evidenceClose');
  await pause(800);
  await page.evaluate(() => {
    const end = document.createElement('div');
    end.id = 'demo-end-card';
    end.innerHTML = 'Try DreamTone live <small>maximiliano-olivares.github.io/dreamtone</small>' +
      '<small>Narrated with my verified ElevenLabs voice clone.</small>';
    document.body.appendChild(end);
  });
  await pause(5000);

  await context.close();
  await browser.close();
  const saved = await video.path();
  const target = path.join(OUTPUT, 'dreamtone-screen.webm');
  fs.copyFileSync(saved, target);
  console.log(target);
})().catch(error => {
  console.error(error);
  process.exit(1);
});
