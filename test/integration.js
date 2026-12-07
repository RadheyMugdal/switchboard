/* End-to-end test of the extension against a fake VS Code API.
 * Runs the real compiled code (out/extension.js) with a throwaway HOME folder.
 * Run: npm test
 */
'use strict';
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const Module = require('module');

const HOME = fs.mkdtempSync(path.join(os.tmpdir(), 'switchboard-home-'));
process.env.HOME = HOME;
process.env.USERPROFILE = HOME;
fs.mkdirSync(path.join(HOME, '.claude'));
fs.writeFileSync(path.join(HOME, '.claude', 'CLAUDE.md'), '# shared memory\n');
fs.writeFileSync(path.join(HOME, '.claude.json'), JSON.stringify({ oauthAccount: { emailAddress: 'me@personal.dev' } }));

// ---------------- fake vscode ----------------
const log = { terminals: [], info: [], warn: [], errors: [], statusMsgs: [], executed: [], posted: [] };
const answers = { modal: [], info: [], warn: [], quickPick: [], input: [] };
class EventEmitter {
  constructor() { this.l = []; this.event = (fn) => { this.l.push(fn); return { dispose() {} }; }; }
  fire(v) { this.l.forEach((f) => f(v)); }
}
const memento = () => { const m = new Map(); return { get: (k, d) => (m.has(k) ? m.get(k) : d), update: async (k, v) => { m.set(k, v); }, keys: () => [...m.keys()] }; };
const settings = { global: {}, workspace: {} };
const cfgListeners = [];
function getConfiguration(section) {
  const key = (k) => `${section}.${k}`;
  return {
    get: (k, d) => { const f = key(k); return f in settings.workspace ? settings.workspace[f] : f in settings.global ? settings.global[f] : d; },
    inspect: (k) => ({ globalValue: settings.global[key(k)], workspaceValue: settings.workspace[key(k)] }),
    update: async (k, v, target) => {
      const bag = target === 2 ? settings.workspace : settings.global;
      if (v === undefined) { delete bag[key(k)]; } else { bag[key(k)] = JSON.parse(JSON.stringify(v)); }
      cfgListeners.forEach((fn) => fn({ affectsConfiguration: (s) => key(k).startsWith(s) }));
    },
  };
}
const commands = new Map();
const Uri = {
  file: (p) => ({ fsPath: p, path: p, toString: () => p }),
  joinPath: (u, ...p) => Uri.file(path.join(u.fsPath, ...p)),
  parse: (s) => ({ toString: () => s }),
};
let webviewProvider;
const envColl = { vars: new Map(), persistent: false, description: '', clear() { this.vars.clear(); }, replace(k, v) { this.vars.set(k, v); } };
const vscode = {
  EventEmitter, Uri,
  ThemeIcon: class { constructor(id, c) { this.id = id; this.color = c; } },
  ThemeColor: class { constructor(id) { this.id = id; } },
  MarkdownString: class { constructor() { this.value = ''; } appendMarkdown(s) { this.value += s; return this; } },
  StatusBarAlignment: { Left: 1, Right: 2 },
  ConfigurationTarget: { Global: 1, Workspace: 2, WorkspaceFolder: 3 },
  QuickPickItemKind: { Separator: -1, Default: 0 },
  window: {
    createStatusBarItem: () => ({ show() {}, dispose() {}, text: '', tooltip: '', color: undefined }),
    registerWebviewViewProvider: (id, p) => { webviewProvider = p; return { dispose() {} }; },
    createTerminal: (o) => { const t = { opts: o, sent: [], sendText(x) { this.sent.push(x); }, show() {}, dispose() {} }; log.terminals.push(t); return t; },
    showInformationMessage: async (msg, ...rest) => { const modal = rest[0] && typeof rest[0] === 'object' && rest[0].modal; log.info.push(msg); return modal ? answers.modal.shift() : answers.info.shift(); },
    showWarningMessage: async (msg, ...rest) => { const modal = rest[0] && typeof rest[0] === 'object' && rest[0].modal; log.warn.push(msg); return modal ? answers.modal.shift() : answers.warn.shift(); },
    showErrorMessage: async (msg) => { log.errors.push(msg); },
    showQuickPick: async (items) => { const f = answers.quickPick.shift(); return f ? items.find(f) : undefined; },
    showInputBox: async () => answers.input.shift(),
    setStatusBarMessage: (m) => { log.statusMsgs.push(m); return { dispose() {} }; },
    onDidCloseTerminal: () => ({ dispose() {} }),
    onDidChangeWindowState: () => ({ dispose() {} }),
    createOutputChannel: () => ({ appendLine() {}, clear() {}, show() {}, dispose() {} }),
    showTextDocument: async () => {},
  },
  commands: {
    registerCommand: (id, fn) => { commands.set(id, fn); return { dispose() {} }; },
    executeCommand: async (id, ...args) => { log.executed.push(id); if (commands.has(id)) { return commands.get(id)(...args); } },
  },
  workspace: {
    getConfiguration,
    workspaceFolders: [{ uri: Uri.file(path.join(HOME, 'project')) }],
    onDidChangeConfiguration: (fn) => { cfgListeners.push(fn); return { dispose() {} }; },
  },
  env: { shell: '/bin/bash', clipboard: { writeText: async () => {} }, openExternal: async () => true },
  extensions: { getExtension: (id) => (id === 'anthropic.claude-code' ? { id, packageJSON: { contributes: { commands: [
    { command: 'claude-vscode.sidebar.open', title: 'Open in Side Bar', category: 'Claude Code' },
    { command: 'claude-vscode.editor.open', title: 'Open in New Tab', category: 'Claude Code' },
    { command: 'claude-vscode.terminal.open', title: 'Open in Terminal', category: 'Claude Code' },
  ] } } } : undefined) },
};
const origResolve = Module._resolveFilename;
Module._resolveFilename = function (req, ...rest) { return req === 'vscode' ? 'vscode' : origResolve.call(this, req, ...rest); };
require.cache.vscode = { id: 'vscode', filename: 'vscode', loaded: true, exports: vscode };

// ---------------- run ----------------
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const ext = require(path.join(__dirname, '..', 'out', 'extension.js'));
const context = {
  globalState: memento(), workspaceState: memento(), subscriptions: [],
  environmentVariableCollection: envColl,
  extensionUri: Uri.file(path.join(__dirname, '..')),
  extension: { id: 'test.switchboard-claude-code' },
};

let lastState;
const webview = {
  options: {}, html: '', cspSource: 'vscode-resource:',
  asWebviewUri: (u) => u,
  postMessage: async (m) => { if (m.type === 'state') { lastState = m.state; } log.posted.push(m.type); return true; },
  onDidReceiveMessage: (fn) => { webview.handler = fn; return { dispose() {} }; },
};
const view = { webview, visible: true, onDidChangeVisibility: () => ({ dispose() {} }) };
const ui = async (m) => { await webview.handler(m); await sleep(30); };
const acct = (label) => lastState.accounts.find((a) => a.label === label);

(async () => {
  ext.activate(context);
  webviewProvider.resolveWebviewView(view);
  assert.ok(webview.html.includes('Content-Security-Policy'), 'webview has a CSP');
  await ui({ type: 'ready' });

  // 1. Default account shows the existing login, CLI check finished (missing here = fine)
  assert.strictEqual(lastState.accounts.length, 1);
  assert.strictEqual(acct('Default').email, 'me@personal.dev');
  assert.ok(acct('Default').isEffective);
  await sleep(300);
  assert.ok(['ok', 'missing'].includes(lastState.health.cli), 'CLI check completes');
  assert.ok(log.executed.includes('workbench.action.openWalkthrough'), 'first run opens the walkthrough');

  // 2. Add "Work" from the inline form -> folder, shared CLAUDE.md, sign-in terminal, waiting state
  await ui({ type: 'add', label: 'Work', color: 'blue' });
  const work = acct('Work');
  assert.ok(work, 'Work account exists');
  assert.ok(fs.existsSync(work.dir), 'folder created');
  assert.ok(fs.lstatSync(path.join(work.dir, 'CLAUDE.md')).isSymbolicLink(), 'CLAUDE.md linked');
  const term = log.terminals.at(-1);
  assert.match(term.sent[0], /^export CLAUDE_CONFIG_DIR='.*work'; claude$/, 'terminal launches claude with the Work folder');
  assert.strictEqual(term.opts.color.id, 'terminal.ansiBlue', 'terminal tab uses the account color');
  assert.deepStrictEqual(lastState.health.pendingSignIn, [work.id], 'card shows waiting for sign-in');

  // 3. Login lands on disk -> detected live (poller runs every 2s)
  fs.writeFileSync(path.join(work.dir, '.claude.json'), JSON.stringify({ oauthAccount: { emailAddress: 'me@company.dev', organizationName: 'Company' } }));
  await sleep(2300);
  await ui({ type: 'ready' });
  assert.strictEqual(acct('Work').email, 'me@company.dev');
  assert.deepStrictEqual(lastState.health.pendingSignIn, []);
  assert.ok(log.statusMsgs.some((m) => m.includes('Work signed in as me@company.dev')), 'sign-in confirmed in status bar');

  // 4. Make Work active -> terminals get CLAUDE_CONFIG_DIR, no chat prompt (feature off)
  //    The first switch offers the chat panel once; "Not Now" leaves it off.
  const modalsBefore = log.info.length;
  answers.info.push('Not Now');
  await ui({ type: 'makeActive', id: work.id });
  await sleep(20);
  assert.strictEqual(envColl.vars.get('CLAUDE_CONFIG_DIR'), work.dir);
  assert.strictEqual(log.info.length, modalsBefore + 1, 'one offer after the first switch');
  assert.ok(log.info.at(-1).includes('Claude Code chat panel too'));
  assert.ok(!settings.global['switchboard.syncChatPanel'], 'Not Now keeps it off');
  assert.ok(acct('Work').isEffective);
  await ui({ type: 'makeActive', id: 'default' });
  await ui({ type: 'makeActive', id: work.id });
  await sleep(20);
  assert.strictEqual(log.info.length, modalsBefore + 1, 'never offered twice');

  // 5. Turn on chat panel sync -> claudeCode.environmentVariables gets Work, other entries kept
  settings.global['claudeCode.environmentVariables'] = [{ name: 'FOO', value: 'bar' }];
  await ui({ type: 'toggleChatPanel' });
  assert.strictEqual(settings.global['switchboard.syncChatPanel'], true);
  assert.deepStrictEqual(settings.global['claudeCode.environmentVariables'], [{ name: 'FOO', value: 'bar' }, { name: 'CLAUDE_CONFIG_DIR', value: work.dir }]);
  assert.ok(lastState.chat.enabled && lastState.chat.pendingReload, 'panel asks for a reload');

  // 6. Back to Default = what the chat panel started with -> no prompt, no reload needed
  const infoBefore = log.info.length;
  await ui({ type: 'makeActive', id: 'default' });
  assert.strictEqual(log.info.length, infoBefore, 'no prompt when no reload is needed');
  assert.ok(!envColl.vars.has('CLAUDE_CONFIG_DIR'), 'default account leaves the variable unset');
  assert.deepStrictEqual(settings.global['claudeCode.environmentVariables'], [{ name: 'FOO', value: 'bar' }]);
  assert.ok(!lastState.chat.pendingReload);

  //    Lock-file check: this window started on Default, so a lock under Work for our pid
  //    means the chat panel is on another account; a lock only in ~/.claude proves nothing.
  fs.mkdirSync(path.join(HOME, '.claude', 'ide'), { recursive: true });
  fs.writeFileSync(path.join(HOME, '.claude', 'ide', '1111.lock'), JSON.stringify({ pid: process.pid, workspaceFolders: [], authToken: 'secret' }));
  await ui({ type: 'health' });
  assert.strictEqual(lastState.chat.check, 'unknown', 'a lock in ~/.claude is not evidence');
  fs.mkdirSync(path.join(work.dir, 'ide'), { recursive: true });
  fs.writeFileSync(path.join(work.dir, 'ide', '2222.lock'), JSON.stringify({ pid: process.pid, workspaceFolders: [], authToken: 'secret' }));
  await ui({ type: 'health' });
  assert.strictEqual(lastState.chat.check, 'other');
  assert.strictEqual(lastState.chat.actualLabel, 'Work');
  assert.ok(!JSON.stringify(lastState).includes('secret'), 'token never reaches the panel');
  fs.rmSync(path.join(work.dir, 'ide'), { recursive: true });
  await ui({ type: 'health' });
  assert.strictEqual(lastState.chat.check, 'unknown');

  // 7. Switching to Work now needs a reload -> ONE confirmation; cancelling changes nothing
  answers.modal.push(undefined);
  await ui({ type: 'makeActive', id: work.id });
  assert.ok(log.info.at(-1).startsWith('Switch to "Work"'), 'asked once before switching');
  assert.ok(acct('Default').isEffective, 'cancel keeps the current account');
  answers.modal.push('Switch & Reload');
  await ui({ type: 'makeActive', id: work.id });
  assert.ok(log.executed.includes('workbench.action.reloadWindow'), 'Switch & Reload reloads');
  assert.ok(acct('Work').isEffective);
  await ui({ type: 'makeActive', id: 'default' });

  // 8. Per-workspace pin
  answers.modal.push('Switch, Reload Later');
  await ui({ type: 'setWorkspace', id: work.id });
  assert.ok(acct('Work').isWorkspace && acct('Work').isEffective);
  assert.strictEqual(envColl.vars.get('CLAUDE_CONFIG_DIR'), work.dir);
  assert.deepStrictEqual(settings.workspace['claudeCode.environmentVariables'], [{ name: 'CLAUDE_CONFIG_DIR', value: work.dir }]);

  // 9. Same login on two accounts -> issue with a fix button on the card
  await ui({ type: 'add', label: 'Client A', color: 'green' });
  const client = acct('Client A');
  fs.writeFileSync(path.join(client.dir, '.claude.json'), JSON.stringify({ oauthAccount: { emailAddress: 'me@company.dev' } }));
  await sleep(2300);
  await ui({ type: 'ready' });
  assert.ok(log.warn.some((w) => w.includes('the same login as "Work"')), 'warned about duplicate login');
  assert.ok(lastState.health.issues[client.id].some((i) => i.text.startsWith('Same login as')));

  // 10. Hooks hard-coding ~/.claude are flagged
  fs.writeFileSync(path.join(client.dir, 'settings.json'), JSON.stringify({ hooks: { Stop: [{ command: '~/.claude/hooks/done.sh' }] } }));
  await ui({ type: 'ready' });
  assert.ok(lastState.health.issues[client.id].some((i) => i.action && i.action.type === 'openSettingsJson'));

  // 11. Remove keeps the folder by default choice; reinstall-style discovery finds it again
  answers.modal.push('Remove, Keep Folder');
  await ui({ type: 'remove', id: client.id });
  assert.ok(!acct('Client A'));
  assert.ok(fs.existsSync(client.dir), 'folder kept');
  await commands.get('switchboard.importExisting')();
  await ui({ type: 'ready' });
  assert.ok(lastState.accounts.some((a) => a.dir === client.dir), 'existing folder rediscovered');

  // 12. Open in the Claude Code chat panel.
  //     Default is what this window's chat panel started with -> opens right away, in a tab.
  await ui({ type: 'openChat', id: 'default' });
  assert.ok(acct('Default').isEffective, 'chat account becomes the active one');
  assert.strictEqual(log.executed.at(-1), 'claude-vscode.editor.open', 'opens the chat in a tab');
  settings.global['claudeCode.preferredLocation'] = 'sidebar';
  await ui({ type: 'openChat', id: 'default' });
  assert.strictEqual(log.executed.at(-1), 'claude-vscode.sidebar.open', 'follows preferredLocation');
  //     Work needs the window to restart on Work: one confirmation, then reload and remember to open.
  answers.modal.push(undefined);
  await ui({ type: 'openChat', id: work.id });
  assert.ok(log.info.at(-1).startsWith('Open "Work" in the Claude Code chat panel'));
  assert.ok(acct('Default').isEffective, 'cancel changes nothing');
  answers.modal.push('Reload & Open');
  await ui({ type: 'openChat', id: work.id });
  assert.ok(acct('Work').isEffective);
  assert.strictEqual(log.executed.at(-1), 'workbench.action.reloadWindow');
  assert.strictEqual(context.globalState.get('switchboard.pendingChatOpen').id, work.id, 'chat opens after the reload');
  //     The openIn setting makes the card's main button open the chat.
  settings.global['switchboard.openIn'] = 'chat';
  await ui({ type: 'ready' });
  assert.strictEqual(lastState.chat.openIn, 'chat');

  // 13. Turning chat sync off removes only our entry
  await ui({ type: 'toggleChatPanel' });
  assert.deepStrictEqual(settings.global['claudeCode.environmentVariables'], [{ name: 'FOO', value: 'bar' }]);
  assert.strictEqual(settings.workspace['claudeCode.environmentVariables'], undefined);

  assert.deepStrictEqual(log.errors, [], 'no error popups');
  console.log('Integration test passed (15 scenarios).');
  context.subscriptions.forEach((d) => d.dispose && d.dispose());
  process.exit(0);
})().catch((e) => { console.error(e); console.error('errors:', log.errors); process.exit(1); });
