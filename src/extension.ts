import * as vscode from 'vscode';
<<<<<<< HEAD
import * as path from 'path';
import { Account, AccountStore, DEFAULT_ID, readStatus } from './accounts';
import { AccountsPanel, PanelMessage } from './panel';
import { colorFor, nextColor } from './colors';
import { applyToChatPanel, claudeExtensionInstalled, currentChatDir, removeFromChatPanel } from './chatPanel';

/** Commands may be called with an Account (from the panel), nothing (palette) or a legacy {account}. */
type Target = Account | { account: Account } | undefined;
function toAccount(t: Target): Account | undefined {
  if (!t) { return undefined; }
  return 'account' in t ? t.account : (t as Account);
}
import { buildLaunchCommand, detectShell } from './shell';
import { checkAccount, claudeVersion, linkShared } from './shared';

const DEFAULT_SHARED_ITEMS = ['CLAUDE.md', 'commands', 'agents', 'skills', 'output-styles'];

let store: AccountStore;
let statusBar: vscode.StatusBarItem;
let ctxRef: vscode.ExtensionContext;
let panel: AccountsPanel;
/** Terminals we launched → account id, for the "running" indicators. */
const running = new Map<vscode.Terminal, string>();
/** Set when we changed the chat panel's setting and a reload is needed for it to take effect. */
let chatReloadPending = false;
/** Account id the chat panel was started with in this window (captured at activation). */
let chatStartedWith: string | undefined;
/** Accounts we're waiting on to finish signing in → when we started waiting and the email before. */
const pendingSignIn = new Map<string, { since: number; before?: string }>();
let signInTimer: NodeJS.Timeout | undefined;
/** Result of checking whether the claude CLI can be run. */
let cliStatus: 'ok' | 'missing' | 'checking' = 'checking';
let cliVersion = '';
=======
import { Account, AccountStore, DEFAULT_ID, readStatus } from './accounts';
import { AccountItem, AccountsTree } from './tree';
import { buildLaunchCommand, detectShell } from './shell';
import { checkAccount, claudeVersion, linkShared } from './shared';

let store: AccountStore;
let statusBar: vscode.StatusBarItem;
let ctxRef: vscode.ExtensionContext;
>>>>>>> 00f0bf0a5a8ec3c435c4eee430b26f134982da70

export function activate(context: vscode.ExtensionContext): void {
  ctxRef = context;
  store = new AccountStore(context);
<<<<<<< HEAD
  panel = new AccountsPanel(
    context.extensionUri,
    store,
    id => [...running.values()].filter(x => x === id).length,
    handlePanelMessage,
    () => ({
      installed: claudeExtensionInstalled(),
      enabled: chatSyncEnabled(),
      pendingReload: chatReloadPending,
    }),
    () => ({
      cli: cliStatus,
      cliVersion,
      pendingSignIn: [...pendingSignIn.keys()],
      issues: accountIssues(),
    }),
  );

  statusBar = vscode.window.createStatusBarItem(vscode.StatusBarAlignment.Left, 50);
  statusBar.command = 'switchboard.switchAccount';
=======
  const tree = new AccountsTree(store);
  const view = vscode.window.createTreeView('claudeAccounts.list', { treeDataProvider: tree, showCollapseAll: false });

  statusBar = vscode.window.createStatusBarItem(vscode.StatusBarAlignment.Left, 50);
  statusBar.command = 'claudeAccounts.switchAccount';
>>>>>>> 00f0bf0a5a8ec3c435c4eee430b26f134982da70
  statusBar.show();

  const update = () => {
    updateStatusBar();
    applyEnvironment();
<<<<<<< HEAD
    void syncChatPanel('silent');
    updateContextKeys();
  };
  store.onDidChange(update);
  updateStatusBar();
  applyEnvironment();
  // The chat panel read its setting when this window started: work out which account that was.
  const startDir = currentChatDir();
  chatStartedWith = startDir ? (store.list().find(a => !a.isDefault && a.dir === startDir)?.id ?? 'unknown') : DEFAULT_ID;
  // On startup, quietly re-apply (the Claude Code extension has been seen to drop this setting).
  void syncChatPanel('startup');
  updateContextKeys();
  void recheckCli();
  // Pick up account folders that exist on disk but aren't listed (e.g. after reinstalling).
  void store.discoverExisting();

  context.subscriptions.push(
    vscode.window.registerWebviewViewProvider(AccountsPanel.viewId, panel, { webviewOptions: { retainContextWhenHidden: true } }),
    statusBar,
    reg('switchboard.addAccount', async () => {
      // Prefer the inline form in the panel; fall back to an input box.
      try {
        await vscode.commands.executeCommand('switchboard.panel.focus');
        panel.showAddForm();
      } catch {
        await addAccount();
      }
    }),
    reg('switchboard.switchAccount', switchAccount),
    reg('switchboard.showPanel', () => vscode.commands.executeCommand('switchboard.panel.focus')),
    reg('switchboard.openWalkthrough', openWalkthrough),
    reg('switchboard.importExisting', async () => {
      const added = await store.discoverExisting();
      vscode.window.showInformationMessage(added.length
        ? `Found ${added.length} account folder(s): ${added.map(a => a.label).join(', ')}.`
        : `No new account folders found in ${store.profilesRoot()}.`);
    }),
    reg('switchboard.openTerminal', () => openClaude(store.effective())),
    reg('switchboard.openTerminalFor', async (item?: Target) => {
      const acct = toAccount(item) ?? (await pickAccount('Open Claude Code with which account?'));
      if (acct) { openClaude(acct); }
    }),
    reg('switchboard.signIn', async (item?: Target) => {
      const acct = toAccount(item) ?? (await pickAccount('Sign in to which account?'));
      if (acct) { signIn(acct); }
    }),
    reg('switchboard.makeActive', async (item?: Target) => {
      const acct = toAccount(item) ?? (await pickAccount('Make which account active?'));
      if (acct) { await switchTo(acct, 'global'); }
    }),
    reg('switchboard.setWorkspaceAccount', async (item?: Target) => {
      const acct = toAccount(item) ?? (await pickAccount('Use which account in this workspace?'));
=======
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
>>>>>>> 00f0bf0a5a8ec3c435c4eee430b26f134982da70
      if (!acct) { return; }
      if (!vscode.workspace.workspaceFolders?.length) {
        vscode.window.showWarningMessage('Open a folder or workspace first to set a per-workspace account.');
        return;
      }
<<<<<<< HEAD
      await switchTo(acct, 'workspace');
    }),
    reg('switchboard.clearWorkspaceAccount', async () => {
      await switchTo(store.globalActive(), 'clearWorkspace');
    }),
    reg('switchboard.rename', async (item?: Target) => {
      const acct = toAccount(item) ?? (await pickAccount('Rename which account?'));
=======
      await store.setWorkspaceOverride(acct.id);
      vscode.window.showInformationMessage(`This workspace now uses "${acct.label}". New terminals here will use it.`);
    }),
    reg('claudeAccounts.clearWorkspaceAccount', async () => {
      await store.setWorkspaceOverride(undefined);
      vscode.window.showInformationMessage(`Workspace override cleared. Using "${store.globalActive().label}".`);
    }),
    reg('claudeAccounts.rename', async (item?: AccountItem) => {
      const acct = item?.account ?? (await pickAccount('Rename which account?'));
>>>>>>> 00f0bf0a5a8ec3c435c4eee430b26f134982da70
      if (!acct) { return; }
      const label = await vscode.window.showInputBox({ prompt: 'New name', value: acct.label, validateInput: validateLabel });
      if (label && label.trim() !== acct.label) {
        await guard(() => store.rename(acct.id, label.trim()));
      }
    }),
<<<<<<< HEAD
    reg('switchboard.remove', removeAccount),
    reg('switchboard.revealFolder', async (item?: Target) => {
      const acct = toAccount(item) ?? store.effective();
      await vscode.commands.executeCommand('revealFileInOS', vscode.Uri.file(acct.dir));
    }),
    reg('switchboard.copyLaunchCommand', async (item?: Target) => {
      const acct = toAccount(item) ?? (await pickAccount('Copy launch command for which account?'));
=======
    reg('claudeAccounts.remove', removeAccount),
    reg('claudeAccounts.revealFolder', async (item?: AccountItem) => {
      const acct = item?.account ?? store.effective();
      await vscode.commands.executeCommand('revealFileInOS', vscode.Uri.file(acct.dir));
    }),
    reg('claudeAccounts.copyLaunchCommand', async (item?: AccountItem) => {
      const acct = item?.account ?? (await pickAccount('Copy launch command for which account?'));
>>>>>>> 00f0bf0a5a8ec3c435c4eee430b26f134982da70
      if (!acct) { return; }
      const cmd = buildLaunchCommand(currentShell(), acct.isDefault ? undefined : acct.dir, claudeCmd());
      await vscode.env.clipboard.writeText(cmd);
      vscode.window.showInformationMessage(`Copied: ${cmd}`);
    }),
<<<<<<< HEAD
    reg('switchboard.syncShared', syncSharedAll),
    reg('switchboard.toggleChatPanel', toggleChatPanel),
    reg('switchboard.reloadWindow', () => vscode.commands.executeCommand('workbench.action.reloadWindow')),
    reg('switchboard.checkHealth', checkHealth),
    reg('switchboard.refresh', () => store.refresh()),
    // Refresh sign-in status after a Claude terminal closes (e.g. after /login).
    vscode.window.onDidCloseTerminal(t => { running.delete(t); checkPendingSignIns(); store.refresh(); }),
    { dispose: () => { if (signInTimer) { clearInterval(signInTimer); } } },
    vscode.window.onDidChangeWindowState(s => { if (s.focused) { store.refresh(); } }),
    vscode.workspace.onDidChangeConfiguration(e => {
      if (e.affectsConfiguration('switchboard')) { update(); }
      if (e.affectsConfiguration('claudeCode.environmentVariables')) { panel.post(); }
=======
    reg('claudeAccounts.syncShared', syncSharedAll),
    reg('claudeAccounts.checkHealth', checkHealth),
    reg('claudeAccounts.refresh', () => store.refresh()),
    // Refresh sign-in status after a Claude terminal closes (e.g. after /login).
    vscode.window.onDidCloseTerminal(() => store.refresh()),
    vscode.window.onDidChangeWindowState(s => { if (s.focused) { store.refresh(); } }),
    vscode.workspace.onDidChangeConfiguration(e => {
      if (e.affectsConfiguration('claudeAccounts')) { update(); }
>>>>>>> 00f0bf0a5a8ec3c435c4eee430b26f134982da70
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
<<<<<<< HEAD
      vscode.window.showErrorMessage(`Switchboard: ${(e as Error).message}`);
=======
      vscode.window.showErrorMessage(`Claude Accounts: ${(e as Error).message}`);
>>>>>>> 00f0bf0a5a8ec3c435c4eee430b26f134982da70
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
<<<<<<< HEAD
  return vscode.workspace.getConfiguration('switchboard');
=======
  return vscode.workspace.getConfiguration('claudeAccounts');
>>>>>>> 00f0bf0a5a8ec3c435c4eee430b26f134982da70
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
<<<<<<< HEAD
  statusBar.text = `$(circle-filled) Claude: ${eff.label}${ws ? ' $(pinned)' : ''}`;
  statusBar.color = s.signedIn === false ? undefined : colorFor(eff.color, store.list().findIndex(a => a.id === eff.id)).hex;
=======
  statusBar.text = `$(account) Claude: ${eff.label}${ws ? ' $(folder)' : ''}`;
>>>>>>> 00f0bf0a5a8ec3c435c4eee430b26f134982da70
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
<<<<<<< HEAD
    color: new vscode.ThemeColor(colorFor(acct.color, store.list().findIndex(a => a.id === acct.id)).ansi),
=======
>>>>>>> 00f0bf0a5a8ec3c435c4eee430b26f134982da70
    env: { CLAUDE_CONFIG_DIR: dir ?? null } as { [k: string]: string | null },
    cwd: vscode.workspace.workspaceFolders?.[0]?.uri.fsPath,
  });
  const cmd = extraArgs ? `${claudeCmd()} ${extraArgs}` : claudeCmd();
  term.sendText(buildLaunchCommand(currentShell(), dir, cmd), true);
  term.show();
<<<<<<< HEAD
  running.set(term, acct.id);
  panel?.post();
=======
>>>>>>> 00f0bf0a5a8ec3c435c4eee430b26f134982da70
  return term;
}

function signIn(acct: Account): void {
<<<<<<< HEAD
  const s = readStatus(acct);
  // Already signed in: run /login so the user can change which login this account uses.
  openClaude(acct, s.signedIn === true ? '/login' : '');
  pendingSignIn.set(acct.id, { since: Date.now(), before: s.signedIn === true ? s.email : undefined });
  if (!signInTimer) {
    signInTimer = setInterval(checkPendingSignIns, 2000);
  }
  panel?.post();
}

/** Watch accounts that are mid-sign-in and react the moment the login lands on disk. */
function checkPendingSignIns(): void {
  for (const [id, p] of pendingSignIn) {
    const acct = store.get(id);
    if (!acct || Date.now() - p.since > 15 * 60_000) {
      pendingSignIn.delete(id);
      continue;
    }
    const s = readStatus(acct);
    if (s.signedIn === true && s.email !== p.before) {
      pendingSignIn.delete(id);
      store.refresh();
      const dup = store.list().find(a => a.id !== id && readStatus(a).email === s.email && !!s.email);
      if (dup) {
        vscode.window.showWarningMessage(
          `"${acct.label}" signed in as ${s.email}, the same login as "${dup.label}". Use a different Claude login to get a separate account.`,
          'Sign In Again',
        ).then(c => { if (c) { signIn(acct); } });
      } else {
        vscode.window.setStatusBarMessage(`$(pass-filled) ${acct.label} signed in${s.email ? ` as ${s.email}` : ''}`, 6000);
      }
    }
  }
  if (!pendingSignIn.size && signInTimer) {
    clearInterval(signInTimer);
    signInTimer = undefined;
    panel?.post();
  }
}

/**
 * Change the account in one step. If the Claude Code chat panel follows accounts and would
 * need a reload, ask once (switch & reload / switch only / cancel) instead of toasting afterwards.
 */
async function switchTo(acct: Account, scope: 'global' | 'workspace' | 'clearWorkspace'): Promise<void> {
  if (scope === 'workspace' && !vscode.workspace.workspaceFolders?.length) {
    vscode.window.showWarningMessage('Open a folder first to pin an account to it.');
    return;
  }
  const current = store.effective();
  const next = scope === 'clearWorkspace' ? store.globalActive() : acct;
  // What will this window end up using?
  const resulting = scope === 'global' && store.workspaceOverride() ? store.workspaceOverride()! : next;
  let reload = false;
  if (chatSyncEnabled() && claudeExtensionInstalled() && resulting.id !== current.id && resulting.id !== chatStartedWith) {
    const pick = await vscode.window.showInformationMessage(
      `Switch to "${resulting.label}"?`,
      { modal: true, detail: 'Terminals switch right away. The Claude Code chat panel switches after a window reload; your conversations are kept with each account.' },
      'Switch & Reload', 'Switch, Reload Later',
    );
    if (!pick) { return; }
    reload = pick === 'Switch & Reload';
  }
  if (scope === 'global') { await store.setGlobalActive(acct.id); }
  if (scope === 'workspace') { await store.setWorkspaceOverride(acct.id); }
  if (scope === 'clearWorkspace') { await store.setWorkspaceOverride(undefined); }
  await syncChatPanel('silent');
  if (reload) {
    await vscode.commands.executeCommand('workbench.action.reloadWindow');
    return;
  }
  const ws = store.workspaceOverride();
  const note = scope === 'global' && ws && ws.id !== acct.id ? ` (this workspace stays on ${ws.label})` : '';
  vscode.window.setStatusBarMessage(`$(pass-filled) Switched to ${scope === 'clearWorkspace' ? next.label : acct.label}${note}`, 4000);
}

function updateContextKeys(): void {
  const second = store.list().some(a => !a.isDefault && readStatus(a).signedIn === true);
  void vscode.commands.executeCommand('setContext', 'switchboard.hasSecondSignedIn', second);
}

async function recheckCli(): Promise<void> {
  cliStatus = 'checking';
  panel?.post();
  const v = await claudeVersion(claudeCmd());
  cliStatus = v ? 'ok' : 'missing';
  cliVersion = v ?? '';
  panel?.post();
}

/** Problems shown on each card, with a fix. */
function accountIssues(): Record<string, { text: string; action?: { label: string; type: string } }[]> {
  const out: Record<string, { text: string; action?: { label: string; type: string } }[]> = {};
  const byEmail = new Map<string, Account[]>();
  for (const a of store.list()) {
    const s = readStatus(a);
    if (s.email) { byEmail.set(s.email, [...(byEmail.get(s.email) ?? []), a]); }
    for (const i of checkAccount(a)) {
      const hooks = i.message.includes('hard-codes');
      (out[a.id] ??= []).push({
        text: hooks ? 'Hooks point at ~/.claude, so they act on Default' : i.message,
        action: hooks ? { label: 'Open settings.json', type: 'openSettingsJson' } : undefined,
      });
    }
  }
  for (const [, accts] of byEmail) {
    if (accts.length > 1) {
      for (const a of accts) {
        const others = accts.filter(x => x.id !== a.id).map(x => x.label).join(', ');
        (out[a.id] ??= []).push({ text: `Same login as ${others}`, action: a.isDefault ? undefined : { label: 'Sign in again', type: 'signIn' } });
      }
    }
  }
  return out;
}

function openWalkthrough(): Thenable<unknown> {
  return vscode.commands.executeCommand('workbench.action.openWalkthrough', `${ctxRef.extension.id}#getStarted`, false);
}

// ---------- panel ----------

async function handlePanelMessage(m: PanelMessage): Promise<void> {
  const byId = (id: string) => {
    const a = store.get(id);
    if (!a) { throw new Error('That account no longer exists.'); }
    return a;
  };
  const run = (cmd: string, a?: Account) => vscode.commands.executeCommand(cmd, a);
  switch (m.type) {
    case 'open': openClaude(byId(m.id)); break;
    case 'openEffective': openClaude(store.effective()); break;
    case 'signIn': signIn(byId(m.id)); break;
    case 'makeActive': await switchTo(byId(m.id), 'global'); break;
    case 'recheckCli': await recheckCli(); break;
    case 'installCli': await vscode.env.openExternal(vscode.Uri.parse('https://code.claude.com/docs')); break;
    case 'walkthrough': await openWalkthrough(); break;
    case 'openSettingsJson': {
      const a = byId(m.id);
      const f = vscode.Uri.file(path.join(a.dir, 'settings.json'));
      await vscode.window.showTextDocument(f);
      break;
    }
    case 'setWorkspace': await run('switchboard.setWorkspaceAccount', byId(m.id)); break;
    case 'clearWorkspace': await run('switchboard.clearWorkspaceAccount'); break;
    case 'rename': await run('switchboard.rename', byId(m.id)); break;
    case 'remove': await removeAccount(byId(m.id)); break;
    case 'copy': await run('switchboard.copyLaunchCommand', byId(m.id)); break;
    case 'reveal': await run('switchboard.revealFolder', byId(m.id)); break;
    case 'setColor': await store.setColor(m.id, m.color); break;
    case 'add': await addAccount(m.label, m.color, true); break;
    case 'switch': await switchAccount(); break;
    case 'sync': await syncSharedAll(); break;
    case 'health': await checkHealth(); break;
    case 'settings': await vscode.commands.executeCommand('workbench.action.openSettings', 'switchboard'); break;
    case 'toggleChatPanel': await toggleChatPanel(); break;
    case 'reload': await vscode.commands.executeCommand('workbench.action.reloadWindow'); break;
  }
}

// ---------- Claude Code chat panel ----------

function chatSyncEnabled(): boolean {
  return cfg().get<boolean>('syncChatPanel', false);
}

/**
 * Keep the Claude Code chat panel's CLAUDE_CONFIG_DIR in step with the effective account.
 * @param startup true on activation: re-apply silently unless something had to be fixed.
 */
async function syncChatPanel(mode: 'startup' | 'silent'): Promise<void> {
  const startup = mode === 'startup';
  if (!chatSyncEnabled()) { return; }
  const eff = store.effective();
  let changed = false;
  try {
    changed = await applyToChatPanel(eff, !!store.workspaceOverride());
  } catch (e) {
    vscode.window.showWarningMessage(`Couldn't update the Claude Code chat panel setting: ${(e as Error).message}`);
    return;
  }
  // A reload is needed only if the panel is running with a different account than the effective one.
  chatReloadPending = eff.id !== chatStartedWith;
  panel?.post();
  // Only the startup repair toasts; normal switches are confirmed up front in switchTo()
  // and the panel shows a "Reload" banner.
  if (startup && changed && claudeExtensionInstalled() && chatReloadPending) {
    const msg = `The Claude Code chat panel setting was reset, so Switchboard re-applied "${eff.label}". Reload to use it in the chat panel.`;
    const pick = await vscode.window.showInformationMessage(msg, 'Reload Window', 'Later');
    if (pick === 'Reload Window') {
      await vscode.commands.executeCommand('workbench.action.reloadWindow');
    }
  }
}

async function toggleChatPanel(): Promise<void> {
  const on = !chatSyncEnabled();
  if (on && !claudeExtensionInstalled()) {
    const pick = await vscode.window.showWarningMessage(
      'The Claude Code extension (anthropic.claude-code) is not installed. Turn this on anyway?',
      'Turn On', 'Cancel',
    );
    if (pick !== 'Turn On') { return; }
  }
  await cfg().update('syncChatPanel', on, vscode.ConfigurationTarget.Global);
  if (on) {
    await syncChatPanel('silent');
  } else {
    const changed = await removeFromChatPanel();
    chatReloadPending = changed && chatStartedWith !== DEFAULT_ID;
    panel.post();
    if (changed) {
      const pick = await vscode.window.showInformationMessage(
        'The Claude Code chat panel will go back to its own login after a window reload.', 'Reload Window', 'Later');
      if (pick === 'Reload Window') { await vscode.commands.executeCommand('workbench.action.reloadWindow'); }
    }
  }
=======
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
>>>>>>> 00f0bf0a5a8ec3c435c4eee430b26f134982da70
}

// ---------- commands ----------

<<<<<<< HEAD
async function addAccount(presetLabel?: string, presetColor?: string, signInNow = false): Promise<void> {
  const label = presetLabel ?? await vscode.window.showInputBox({
=======
async function addAccount(): Promise<void> {
  const label = await vscode.window.showInputBox({
>>>>>>> 00f0bf0a5a8ec3c435c4eee430b26f134982da70
    title: 'Add Claude Code account',
    prompt: 'Name for this account (e.g. Work, Personal, Client A)',
    validateInput: validateLabel,
  });
  if (!label) { return; }
<<<<<<< HEAD
  const err = validateLabel(label);
  if (err) { throw new Error(err); }
  const color = presetColor ?? nextColor(store.list().map((a, i) => colorFor(a.color, i).key));
  const acct = await store.create(label.trim(), color);
  if (cfg().get<boolean>('autoSyncShared', true)) {
    await linkShared(acct, cfg().get<string>('sharedSource') || '~/.claude', cfg().get<string[]>('sharedItems', DEFAULT_SHARED_ITEMS));
  }
  if (signInNow) {
    signIn(acct);
    return;
=======
  const acct = await store.create(label.trim());
  if (cfg().get<boolean>('autoSyncShared', true)) {
    await linkShared(acct, cfg().get<string>('sharedSource') || '~/.claude', cfg().get<string[]>('sharedItems') || []);
>>>>>>> 00f0bf0a5a8ec3c435c4eee430b26f134982da70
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
<<<<<<< HEAD
  if (pick.action === 'clearWs') { return switchTo(store.globalActive(), 'clearWorkspace'); }
  if (pick.account) {
    // In a pinned workspace, switching changes that workspace's account.
    await switchTo(pick.account, ws ? 'workspace' : 'global');
  }
}

async function removeAccount(item?: Target): Promise<void> {
  const acct = toAccount(item) ?? (await pickAccount('Remove which account?'));
=======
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
>>>>>>> 00f0bf0a5a8ec3c435c4eee430b26f134982da70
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
<<<<<<< HEAD
  const items = cfg().get<string[]>('sharedItems', DEFAULT_SHARED_ITEMS);
=======
  const items = cfg().get<string[]>('sharedItems') || [];
>>>>>>> 00f0bf0a5a8ec3c435c4eee430b26f134982da70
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
<<<<<<< HEAD
  out.appendLine('Switchboard: health check');
  out.appendLine('=========================');
  await recheckCli();
  const v = cliVersion;
  out.appendLine(v ? `✔ Claude Code found: ${v}` : `✖ Could not run "${claudeCmd()} --version". Install Claude Code or set switchboard.claudeCommand.`);
=======
  out.appendLine('Claude Code Accounts: health check');
  out.appendLine('==================================');
  const v = await claudeVersion(claudeCmd());
  out.appendLine(v ? `✔ Claude Code found: ${v}` : `✖ Could not run "${claudeCmd()} --version". Install Claude Code or set claudeAccounts.claudeCommand.`);
>>>>>>> 00f0bf0a5a8ec3c435c4eee430b26f134982da70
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
<<<<<<< HEAD
    output = vscode.window.createOutputChannel('Switchboard');
=======
    output = vscode.window.createOutputChannel('Claude Accounts');
>>>>>>> 00f0bf0a5a8ec3c435c4eee430b26f134982da70
    ctxRef.subscriptions.push(output);
  }
  return output;
}

function maybeShowFirstRun(): void {
<<<<<<< HEAD
  const key = 'switchboard.welcomed';
  if (ctxRef.globalState.get<boolean>(key)) { return; }
  void ctxRef.globalState.update(key, true);
  void openWalkthrough();
=======
  const key = 'claudeAccounts.welcomed';
  if (ctxRef.globalState.get<boolean>(key)) { return; }
  void ctxRef.globalState.update(key, true);
  vscode.window
    .showInformationMessage(
      'Claude Code Accounts is ready. Your existing login is the "Default" account. Add another account to sign in with a second Claude login.',
      'Add Account',
    )
    .then(c => { if (c) { void vscode.commands.executeCommand('claudeAccounts.addAccount'); } });
>>>>>>> 00f0bf0a5a8ec3c435c4eee430b26f134982da70
}
