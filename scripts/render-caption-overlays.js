'use strict';

const fs = require('fs');
const path = require('path');
const { chromium } = require('../tests/node_modules/playwright-core');

const ROOT = path.resolve(__dirname, '..');
const SOURCE = path.join(ROOT, 'media', 'dreamtone-walkthrough.srt');
const OUTPUT = path.join(ROOT, 'media', 'working', 'captions');
const CHROME = process.env.CHROME_PATH || [
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/Applications/Chromium.app/Contents/MacOS/Chromium',
  '/usr/bin/google-chrome',
  '/usr/bin/chromium',
].find(fs.existsSync);

if (!CHROME) {
  throw new Error('Chrome/Chromium not found. Set CHROME_PATH to the browser executable.');
}

function cuesFromSrt(source) {
  return source.trim().split(/\n\s*\n/).map(block => {
    const lines = block.split(/\r?\n/);
    return {
      index: Number(lines[0]),
      text: lines.slice(2).join(' '),
    };
  });
}

(async () => {
  fs.mkdirSync(OUTPUT, { recursive: true });
  const browser = await chromium.launch({ executablePath: CHROME, args: ['--no-sandbox'] });
  const page = await browser.newPage({ viewport: { width: 1920, height: 200 } });
  const cues = cuesFromSrt(fs.readFileSync(SOURCE, 'utf8'));
  for (const cue of cues) {
    await page.setContent(`
      <style>
        html, body { width: 1920px; height: 200px; margin: 0; background: transparent; }
        body { display: grid; place-items: center; }
        div {
          max-width: 1540px;
          padding: 13px 24px 15px;
          border-radius: 14px;
          color: white;
          background: rgba(0, 0, 0, .78);
          box-shadow: 0 8px 28px rgba(0, 0, 0, .35);
          font: 600 32px/1.28 Arial, sans-serif;
          text-align: center;
        }
      </style>
      <div>${cue.text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')}</div>
    `);
    await page.screenshot({
      path: path.join(OUTPUT, `${String(cue.index).padStart(3, '0')}.png`),
      omitBackground: true,
    });
  }
  await browser.close();
  console.log(`${cues.length} caption overlays rendered`);
})().catch(error => {
  console.error(error);
  process.exit(1);
});
