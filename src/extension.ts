import * as vscode from 'vscode';
import { Account, AccountStore, DEFAULT_ID, readStatus } from './accounts';
import { AccountItem, AccountsTree } from './tree';
import { buildLaunchCommand, detectShell } from './shell';
import { checkAccount, claudeVersion, linkShared } from './shared';

let store: AccountStore;
let statusBar: vscode.StatusBarItem;
let ctxRef: vscode.ExtensionContext;

export function activate(context: vscode.ExtensionContext): void {
  ctxRef = context;
  store = new AccountStore(context);
  const tree = new AccountsTree(store);
  const view = vscode.window.createTreeView('claudeAccounts.list', { treeDataProvider: tree, showCollapseAll: false });

  statusBar = vscode.window.createStatusBarItem(vscode.StatusBarAlignment.Left, 50);
  statusBar.command = 'claudeAccounts.switchAccount';
  statusBar.show();

  const update = () => {
    updateStatusBar();
    applyEnvironment();
  };
  store.onDidChange(update);
  update();

  context.subscriptions.push(
    view,
    statusBar,
    reg('claudeAccounts.addAccount', addAccount),
    reg('claudeAccounts.switchAccount', switchAccount),
    reg('claudeAccounts.openTerminal', () => openClaude(store.effective())),
    reg('claudeAccounts.openTerminalFor', async (item?: AccountItem) => {
      const acct = item?.account ?? (await pickAccount('Open Claude Code with which account?'));
      if (acct) { openClaude(acct); }
    }),
    reg('claudeAccounts.signIn', async (item?: AccountItem) => {
      const acct = item?.account ?? (await pickAccount('Sign in to which account?'));
      if (acct) { signIn(acct); }
    }),
    reg('claudeAccounts.makeActive', async (item?: AccountItem) => {
      const acct = item?.account ?? (await pickAccount('Make which account active?'));
      if (acct) { await makeActive(acct); }
    }),
    reg('claudeAccounts.setWorkspaceAccount', async (item?: AccountItem) => {
      const acct = item?.account ?? (await pickAccount('Use which account in this workspace?'));
      if (!acct) { return; }
      if (!vscode.workspace.workspaceFolders?.length) {
        vscode.window.showWarningMessage('Open a folder or workspace first to set a per-workspace account.');
        return;
      }
      await store.setWorkspaceOverride(acct.id);
      vscode.window.showInformationMessage(`This workspace now uses "${acct.label}". New terminals here will use it.`);
    }),
    reg('claudeAccounts.clearWorkspaceAccount', async () => {
      await store.setWorkspaceOverride(undefined);
      vscode.window.showInformationMessage(`Workspace override cleared. Using "${store.globalActive().label}".`);
    }),
    reg('claudeAccounts.rename', async (item?: AccountItem) => {
      const acct = item?.account ?? (await pickAccount('Rename which account?'));
      if (!acct) { return; }
      const label = await vscode.window.showInputBox({ prompt: 'New name', value: acct.label, validateInput: validateLabel });
      if (label && label.trim() !== acct.label) {
        await guard(() => store.rename(acct.id, label.trim()));
      }
    }),
    reg('claudeAccounts.remove', removeAccount),
    reg('claudeAccounts.revealFolder', async (item?: AccountItem) => {
      const acct = item?.account ?? store.effective();
      await vscode.commands.executeCommand('revealFileInOS', vscode.Uri.file(acct.dir));
    }),
    reg('claudeAccounts.copyLaunchCommand', async (item?: AccountItem) => {
      const acct = item?.account ?? (await pickAccount('Copy launch command for which account?'));
      if (!acct) { return; }
      const cmd = buildLaunchCommand(currentShell(), acct.isDefault ? undefined : acct.dir, claudeCmd());
      await vscode.env.clipboard.writeText(cmd);
      vscode.window.showInformationMessage(`Copied: ${cmd}`);
    }),
    reg('claudeAccounts.syncShared', syncSharedAll),
    reg('claudeAccounts.checkHealth', checkHealth),
    reg('claudeAccounts.refresh', () => store.refresh()),
    // Refresh sign-in status after a Claude terminal closes (e.g. after /login).
    vscode.window.onDidCloseTerminal(() => store.refresh()),
    vscode.window.onDidChangeWindowState(s => { if (s.focused) { store.refresh(); } }),
    vscode.workspace.onDidChangeConfiguration(e => {
      if (e.affectsConfiguration('claudeAccounts')) { update(); }
    }),
  );

  maybeShowFirstRun();
}

export function deactivate(): void { /* nothing */ }

// ---------- helpers ----------

function reg(id: string, fn: (...args: any[]) => unknown): vscode.Disposable {
  return vscode.commands.registerCommand(id, async (...args: any[]) => {
    try {
      await fn(...args);
    } catch (e) {
      vscode.window.showErrorMessage(`Claude Accounts: ${(e as Error).message}`);
    }
  });
}

async function guard(fn: () => Promise<unknown>): Promise<void> {
  try {
    await fn();
  } catch (e) {
    vscode.window.showErrorMessage((e as Error).message);
  }
}

function cfg() {
  return vscode.workspace.getConfiguration('claudeAccounts');
}

function claudeCmd(): string {
  return (cfg().get<string>('claudeCommand') || 'claude').trim();
}

function currentShell() {
  return detectShell(vscode.env.shell, process.platform);
}

function validateLabel(v: string): string | undefined {
  const t = v.trim();
  if (!t) { return 'Enter a name'; }
  if (t.length > 40) { return 'Keep it under 40 characters'; }
  return undefined;
}

function describe(a: Account): string {
  const s = readStatus(a);
  if (s.signedIn === true) { return s.email ?? 'signed in'; }
  if (s.signedIn === false) { return 'not signed in'; }
  return 'status unknown';
}

async function pickAccount(placeHolder: string): Promise<Account | undefined> {
  const eff = store.effective();
  const items = store.list().map(a => ({
    label: `${a.id === eff.id ? '$(pass-filled) ' : '$(account) '}${a.label}`,
    description: describe(a),
    detail: a.dir,
    account: a,
  }));
  const pick = await vscode.window.showQuickPick(items, { placeHolder, matchOnDescription: true });
  return pick?.account;
}

function updateStatusBar(): void {
  const eff = store.effective();
  const ws = store.workspaceOverride();
  const s = readStatus(eff);
  statusBar.text = `$(account) Claude: ${eff.label}${ws ? ' $(folder)' : ''}`;
  const md = new vscode.MarkdownString(undefined, true);
  md.appendMarkdown(`**Claude Code account:** ${eff.label}\n\n`);
  if (s.email) { md.appendMarkdown(`${s.email}\n\n`); }
  md.appendMarkdown(ws ? '_Set for this workspace only._\n\n' : '_Active in all windows._\n\n');
  md.appendMarkdown('Click to switch account.');
  statusBar.tooltip = md;
  statusBar.backgroundColor = s.signedIn === false ? new vscode.ThemeColor('statusBarItem.warningBackground') : undefined;
}

/** Make `claude` typed in any new VS Code terminal use the effective account. */
function applyEnvironment(): void {
  const coll = ctxRef.environmentVariableCollection;
  coll.persistent = true;
  coll.clear();
  if (!cfg().get<boolean>('applyToAllTerminals', true)) {
    return;
  }
  const eff = store.effective();
  coll.description = `Claude Code account: ${eff.label}`;
  if (!eff.isDefault) {
    coll.replace('CLAUDE_CONFIG_DIR', eff.dir);
  }
  // For the default account we leave the environment untouched.
}

function openClaude(acct: Account, extraArgs = ''): vscode.Terminal {
  const dir = acct.isDefault ? undefined : acct.dir;
  const term = vscode.window.createTerminal({
    name: `Claude · ${acct.label}`,
    iconPath: new vscode.ThemeIcon('sparkle'),
    env: { CLAUDE_CONFIG_DIR: dir ?? null } as { [k: string]: string | null },
    cwd: vscode.workspace.workspaceFolders?.[0]?.uri.fsPath,
  });
  const cmd = extraArgs ? `${claudeCmd()} ${extraArgs}` : claudeCmd();
  term.sendText(buildLaunchCommand(currentShell(), dir, cmd), true);
  term.show();
  return term;
}

function signIn(acct: Account): void {
  openClaude(acct);
  const s = readStatus(acct);
  vscode.window.showInformationMessage(
    s.signedIn === true
      ? `"${acct.label}" is already signed in${s.email ? ` as ${s.email}` : ''}. To change login, type /login in the terminal.`
      : `Finish signing in to "${acct.label}" in the terminal (pick "Claude account" and complete the browser login). Use a different Claude account for each profile.`,
  );
}

async function makeActive(acct: Account): Promise<void> {
  await store.setGlobalActive(acct.id);
  const ws = store.workspaceOverride();
  const note = ws && ws.id !== acct.id ? ` (this workspace still uses "${ws.label}")` : '';
  vscode.window.showInformationMessage(`Active Claude account: ${acct.label}${note}. New terminals will use it.`);
}

// ---------- commands ----------

async function addAccount(): Promise<void> {
  const label = await vscode.window.showInputBox({
    title: 'Add Claude Code account',
    prompt: 'Name for this account (e.g. Work, Personal, Client A)',
    validateInput: validateLabel,
  });
  if (!label) { return; }
  const acct = await store.create(label.trim());
  if (cfg().get<boolean>('autoSyncShared', true)) {
    await linkShared(acct, cfg().get<string>('sharedSource') || '~/.claude', cfg().get<string[]>('sharedItems') || []);
  }
  const choice = await vscode.window.showInformationMessage(
    `Account "${acct.label}" created. Sign in now?`,
    'Sign In', 'Later',
  );
  if (choice === 'Sign In') {
    signIn(acct);
  }
}

async function switchAccount(): Promise<void> {
  const eff = store.effective();
  const ws = store.workspaceOverride();
  type Item = vscode.QuickPickItem & { account?: Account; action?: string };
  const items: Item[] = store.list().map(a => ({
    label: `${a.id === eff.id ? '$(pass-filled)' : '$(account)'} ${a.label}`,
    description: describe(a),
    account: a,
  }));
  items.push({ label: '', kind: vscode.QuickPickItemKind.Separator });
  items.push({ label: '$(add) Add account…', action: 'add' });
  if (ws) {
    items.push({ label: '$(close) Clear workspace override', action: 'clearWs', description: `currently "${ws.label}"` });
  }
  const pick = await vscode.window.showQuickPick(items, { placeHolder: `Active: ${eff.label}. Pick an account to make active.` });
  if (!pick) { return; }
  if (pick.action === 'add') { return addAccount(); }
  if (pick.action === 'clearWs') { return store.setWorkspaceOverride(undefined); }
  if (pick.account) {
    if (ws) {
      // Respect the user's intent: switching from the status bar in an overridden
      // workspace changes that workspace's account.
      await store.setWorkspaceOverride(pick.account.id);
    } else {
      await makeActive(pick.account);
    }
  }
}

async function removeAccount(item?: AccountItem): Promise<void> {
  const acct = item?.account ?? (await pickAccount('Remove which account?'));
  if (!acct) { return; }
  if (acct.id === DEFAULT_ID) {
    vscode.window.showWarningMessage('The Default account is Claude Code\'s normal setup and can\'t be removed.');
    return;
  }
  const keep = 'Remove, Keep Folder';
  const del = 'Remove and Delete Folder';
  const choice = await vscode.window.showWarningMessage(
    `Remove "${acct.label}"?`,
    {
      modal: true,
      detail: `"Delete Folder" permanently deletes ${acct.dir}, including this account's login, history and settings. This cannot be undone. On macOS the login token in Keychain is not removed; run /logout in that account first if you want it gone.`,
    },
    keep, del,
  );
  if (!choice) { return; }
  await store.remove(acct.id, choice === del);
  vscode.window.showInformationMessage(`Removed "${acct.label}".`);
}

async function syncSharedAll(): Promise<void> {
  const src = cfg().get<string>('sharedSource') || '~/.claude';
  const items = cfg().get<string[]>('sharedItems') || [];
  const lines: string[] = [];
  for (const a of store.list().filter(x => !x.isDefault)) {
    const r = await linkShared(a, src, items);
    const bits = [];
    if (r.linked.length) { bits.push(`linked ${r.linked.join(', ')}`); }
    if (r.copied.length) { bits.push(`copied ${r.copied.join(', ')}`); }
    const realSkips = r.skipped.filter(s => s.reason !== 'not found in source');
    if (realSkips.length) { bits.push(`skipped ${realSkips.map(s => `${s.item} (${s.reason})`).join(', ')}`); }
    lines.push(`${a.label}: ${bits.join('; ') || 'nothing to link'}`);
  }
  if (!lines.length) {
    vscode.window.showInformationMessage('No extra accounts to sync yet. Add an account first.');
    return;
  }
  const out = getOutput();
  out.appendLine(`[sync] source ${src}`);
  lines.forEach(l => out.appendLine('  ' + l));
  vscode.window.showInformationMessage('Shared config synced to all accounts.', 'Show Details').then(c => { if (c) { out.show(); } });
}

async function checkHealth(): Promise<void> {
  const out = getOutput();
  out.clear();
  out.appendLine('Claude Code Accounts: health check');
  out.appendLine('==================================');
  const v = await claudeVersion(claudeCmd());
  out.appendLine(v ? `✔ Claude Code found: ${v}` : `✖ Could not run "${claudeCmd()} --version". Install Claude Code or set claudeAccounts.claudeCommand.`);
  out.appendLine(`Shell detected: ${vscode.env.shell || '(unknown)'} → ${currentShell()}`);
  out.appendLine(`Profiles folder: ${store.profilesRoot()}`);
  out.appendLine('');
  let problems = v ? 0 : 1;
  const emails = new Map<string, string[]>();
  for (const a of store.list()) {
    const s = readStatus(a);
    out.appendLine(`• ${a.label}  [${a.dir}]`);
    out.appendLine(`    status: ${describe(a)}${s.organization ? ` (${s.organization})` : ''}`);
    if (s.email) { emails.set(s.email, [...(emails.get(s.email) ?? []), a.label]); }
    for (const i of checkAccount(a)) {
      problems++;
      out.appendLine(`    ${i.level === 'error' ? '✖' : '⚠'} ${i.message}`);
    }
  }
  for (const [email, labels] of emails) {
    if (labels.length > 1) {
      problems++;
      out.appendLine(`⚠ ${email} is signed in on several profiles (${labels.join(', ')}). They share one usage limit.`);
    }
  }
  out.appendLine('');
  out.appendLine(problems ? `${problems} issue(s) found.` : 'All good.');
  out.show(true);
}

let output: vscode.OutputChannel | undefined;
function getOutput(): vscode.OutputChannel {
  if (!output) {
    output = vscode.window.createOutputChannel('Claude Accounts');
    ctxRef.subscriptions.push(output);
  }
  return output;
}

function maybeShowFirstRun(): void {
  const key = 'claudeAccounts.welcomed';
  if (ctxRef.globalState.get<boolean>(key)) { return; }
  void ctxRef.globalState.update(key, true);
  vscode.window
    .showInformationMessage(
      'Claude Code Accounts is ready. Your existing login is the "Default" account. Add another account to sign in with a second Claude login.',
      'Add Account',
    )
    .then(c => { if (c) { void vscode.commands.executeCommand('claudeAccounts.addAccount'); } });
}
