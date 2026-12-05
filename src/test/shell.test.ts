// Plain Node tests for the pure helpers (no VS Code needed). Run: npm test
import * as assert from 'assert';
import * as os from 'os';
import * as fs from 'fs';
import * as path from 'path';
import { buildLaunchCommand, detectShell } from '../shell';
import { slugify, expandHome } from '../paths';

assert.strictEqual(detectShell('/bin/zsh', 'darwin'), 'posix');
assert.strictEqual(detectShell('/usr/bin/fish', 'linux'), 'fish');
assert.strictEqual(detectShell('C:\\Program Files\\PowerShell\\7\\pwsh.exe', 'win32'), 'powershell');
assert.strictEqual(detectShell('C:\\Windows\\System32\\cmd.exe', 'win32'), 'cmd');
assert.strictEqual(detectShell('C:\\Program Files\\Git\\bin\\bash.exe', 'win32'), 'posix');
assert.strictEqual(detectShell(undefined, 'win32'), 'powershell');
assert.strictEqual(detectShell('', 'linux'), 'posix');

assert.strictEqual(buildLaunchCommand('posix', "/home/a/it's", 'claude'), `export CLAUDE_CONFIG_DIR='/home/a/it'\\''s'; claude`);
assert.strictEqual(buildLaunchCommand('posix', undefined, 'claude'), 'unset CLAUDE_CONFIG_DIR; claude');
assert.strictEqual(buildLaunchCommand('powershell', "C:\\U\\o'k", 'claude /login'), `$env:CLAUDE_CONFIG_DIR = 'C:\\U\\o''k'; claude /login`);
assert.strictEqual(buildLaunchCommand('cmd', 'C:\\x y', 'claude'), 'set "CLAUDE_CONFIG_DIR=C:\\x y" && claude');
assert.strictEqual(buildLaunchCommand('fish', '/x', 'claude'), `set -gx CLAUDE_CONFIG_DIR '/x'; claude`);

assert.strictEqual(slugify('Work Account!'), 'work-account');
assert.strictEqual(slugify('  '), 'account');
assert.strictEqual(expandHome('~/.claude-accounts'), path.join(os.homedir(), '.claude-accounts'));

// Real shell check: the posix command really sets the variable (and quoting survives).
import { execSync } from 'child_process';
const tricky = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'cca-')), "it's a dir");
const out = execSync(buildLaunchCommand('posix', tricky, 'printf %s "$CLAUDE_CONFIG_DIR"'), { shell: '/bin/bash' }).toString();
assert.strictEqual(out, tricky);
const unset = execSync(buildLaunchCommand('posix', undefined, 'printf %s "${CLAUDE_CONFIG_DIR:-none}"'), { shell: '/bin/bash', env: { ...process.env, CLAUDE_CONFIG_DIR: '/wrong' } }).toString();
assert.strictEqual(unset, 'none');

console.log('All shell/path tests passed.');
