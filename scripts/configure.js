#!/usr/bin/env node
/* Fill in your publisher ID, GitHub username and name before publishing.
 *
 *   npm run configure -- --publisher my-publisher --github my-github-user --name "My Name"
 */
'use strict';
const fs = require('fs');
const path = require('path');

const args = {};
for (let i = 2; i < process.argv.length; i += 2) {
  const k = process.argv[i].replace(/^--/, '');
  args[k] = process.argv[i + 1];
}
const { publisher, github, name } = args;
if (!publisher || !github || !name) {
  console.error('Usage: npm run configure -- --publisher <publisher-id> --github <github-user> --name "<Your Name>"');
  process.exit(1);
}
if (!/^[a-zA-Z0-9][a-zA-Z0-9-]*$/.test(publisher)) {
  console.error('Publisher ID may only contain letters, numbers and dashes.');
  process.exit(1);
}

const root = path.join(__dirname, '..');
const files = ['package.json', 'LICENSE', 'README.md'];
for (const f of files) {
  const p = path.join(root, f);
  const before = fs.readFileSync(p, 'utf8');
  const after = before
    .replace(/YOUR_PUBLISHER_ID/g, publisher)
    .replace(/YOUR_GITHUB_USER/g, github)
    .replace(/YOUR_NAME/g, name);
  if (after !== before) {
    fs.writeFileSync(p, after);
    console.log(`updated ${f}`);
  }
}
const left = files.filter((f) => /YOUR_(PUBLISHER_ID|GITHUB_USER|NAME)/.test(fs.readFileSync(path.join(root, f), 'utf8')));
console.log(left.length ? `Placeholders still in: ${left.join(', ')}` : 'All set. Extension ID: ' + publisher + '.switchboard-claude-code');
