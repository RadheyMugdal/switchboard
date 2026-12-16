// Renders scripts/og/og.html to website/og.png (1200x630) with headless Edge or Chrome.
// Usage: node scripts/og/build.js
const { execFileSync } = require('child_process');
const os = require('os');
const fs = require('fs');
const path = require('path');

const candidates = [
  process.env.CHROME_PATH,
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/usr/bin/google-chrome',
  '/usr/bin/chromium',
].filter(Boolean);
const browser = candidates.find((p) => fs.existsSync(p));
if (!browser) throw new Error('No Chrome or Edge found. Set CHROME_PATH.');

const src = path.join(__dirname, 'og.html');
const out = path.resolve(__dirname, '../../website/og.png');
execFileSync(browser, [
  '--headless=new',
  // own profile, so an already-open browser doesn't swallow the run
  `--user-data-dir=${fs.mkdtempSync(path.join(os.tmpdir(), 'og-'))}`,
  '--disable-gpu',
  '--hide-scrollbars',
  '--force-device-scale-factor=1',
  '--window-size=1200,630',
  '--virtual-time-budget=5000',
  `--screenshot=${out}`,
  'file:///' + src.replace(/\\/g, '/'),
], { stdio: 'inherit' });
console.log('Wrote', out);
