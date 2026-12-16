// Retakes the extension screenshots from the real sidebar code (media/panel.js + panel.css)
// with sample data, using headless Edge or Chrome, then trims each to its content with Pillow.
// Usage: node scripts/screenshots/build.js
// Writes media/screenshots/*.png, media/walkthrough/*.png and website/img/*.png.
const { execFileSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

const root = path.resolve(__dirname, '../..');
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

// scene -> where the image goes
const scenes = {
  panel: ['media/screenshots/panel.png', 'media/walkthrough/panel.png', 'website/img/sidebar.png'],
  add: ['media/screenshots/add.png', 'media/walkthrough/add.png', 'website/img/add.png'],
  menu: ['media/screenshots/menu.png', 'media/walkthrough/menu.png'],
  problems: ['media/screenshots/problems.png', 'website/img/problems.png'],
  chat: ['media/walkthrough/chat.png'],
};

const WIDTH = 320; // a typical sidebar width (set in harness.html); captured at 2x
const WINDOW = 800; // headless won't go as narrow as a sidebar
const HEIGHT = 1100; // tall enough for every scene, trimmed afterwards
const harness = 'file:///' + path.join(__dirname, 'harness.html').replace(/\\/g, '/');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'sb-shots-'));

// On Windows the Edge launcher can return before the headless run has written the file.
function waitForFile(file) {
  const until = Date.now() + 30000;
  let last = -1;
  while (Date.now() < until) {
    const size = fs.existsSync(file) ? fs.statSync(file).size : -1;
    if (size > 0 && size === last) return;
    last = size;
    Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 400);
  }
  throw new Error(`Timed out waiting for ${file}`);
}

for (const [scene, outs] of Object.entries(scenes)) {
  const raw = path.join(tmp, `${scene}.png`);
  execFileSync(browser, [
    '--headless=new',
    `--user-data-dir=${path.join(tmp, 'profile')}`,
    '--allow-file-access-from-files',
    '--disable-gpu',
    '--hide-scrollbars',
    '--force-device-scale-factor=2',
    `--window-size=${WINDOW},${HEIGHT}`,
    '--virtual-time-budget=3000',
    `--screenshot=${raw}`,
    `${harness}?scene=${scene}`,
  ], { stdio: 'ignore' });
  waitForFile(raw);
  for (const out of outs) {
    execFileSync('python', [path.join(__dirname, 'trim.py'), raw, path.join(root, out), String(WIDTH * 2)], { stdio: 'inherit' });
  }
}
