import * as vscode from 'vscode';
import * as path from 'path';
import { Account, AccountStore, DEFAULT_ID, readStatus } from './accounts';
import { AccountsPanel, PanelMessage } from './panel';
import { colorFor, nextColor } from './colors';
import { applyToChatPanel, chatOpenCommand, claudeExtensionInstalled, currentChatDir, removeFromChatPanel } from './chatPanel';
import { findChatLock } from './chatVerify';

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
/** Which account the chat panel really started with, from its lock file (see chatVerify.ts). */
let chatCheck: { state: 'confirmed' | 'other' | 'unknown'; actualLabel?: string } = { state: 'unknown' };
let chatCheckTimer: NodeJS.Timeout | undefined;
const activatedAt = Date.now();
/** Accounts we're waiting on to finish signing in → when we started waiting and the email before. */
const pendingSignIn = new Map<string, { since: number; before?: string }>();
let signInTimer: NodeJS.Timeout | undefined;
/** Result of checking whether the claude CLI can be run. */
let cliStatus: 'ok' | 'missing' | 'checking' = 'checking';
let cliVersion = '';

export function activate(context: vscode.ExtensionContext): void {
  ctxRef = context;
  store = new AccountStore(context);
  panel = new AccountsPanel(
    context.extensionUri,
    store,
    id => [...running.values()].filter(x => x === id).length,
    handlePanelMessage,
    () => ({
      installed: claudeExtensionInstalled(),
      enabled: chatSyncEnabled(),
      pendingReload: chatReloadPending,
      check: chatCheck.state,
      actualLabel: chatCheck.actualLabel,
      openIn: cfg().get<string>('openIn', 'terminal') === 'chat' && claudeExtensionInstalled() ? 'chat' : 'terminal',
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
  statusBar.show();

  const update = () => {
    updateStatusBar();
    applyEnvironment();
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
  startChatCheck();
  resumePendingChatOpen();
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
    reg('switchboard.openChat', () => openInChat(store.effective())),
    reg('switchboard.openChatFor', async (item?: Target) => {
      const a = toAccount(item) ?? (await pickAccount('Open which account in the Claude Code chat panel?'));
      if (a) { await openInChat(a); }
    }),
    reg('switchboard.open', () => openDefault(store.effective())),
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
      if (!acct) { return; }
      if (!vscode.workspace.workspaceFolders?.length) {
        vscode.window.showWarningMessage('Open a folder or workspace first to set a per-workspace account.');
        return;
      }
      await switchTo(acct, 'workspace');
    }),
    reg('switchboard.clearWorkspaceAccount', async () => {
      await switchTo(store.globalActive(), 'clearWorkspace');
    }),
    reg('switchboard.rename', async (item?: Target) => {
      const acct = toAccount(item) ?? (await pickAccount('Rename which account?'));
      if (!acct) { return; }
      const label = await vscode.window.showInputBox({ prompt: 'New name', value: acct.label, validateInput: validateLabel });
      if (label && label.trim() !== acct.label) {
        await guard(() => store.rename(acct.id, label.trim()));
      }
    }),
    reg('switchboard.remove', removeAccount),
    reg('switchboard.revealFolder', async (item?: Target) => {
      const acct = toAccount(item) ?? store.effective();
      await vscode.commands.executeCommand('revealFileInOS', vscode.Uri.file(acct.dir));
    }),
    reg('switchboard.copyLaunchCommand', async (item?: Target) => {
      const acct = toAccount(item) ?? (await pickAccount('Copy launch command for which account?'));
      if (!acct) { return; }
      const cmd = buildLaunchCommand(currentShell(), acct.isDefault ? undefined : acct.dir, claudeCmd());
      await vscode.env.clipboard.writeText(cmd);
      vscode.window.showInformationMessage(`Copied: ${cmd}`);
    }),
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
      if (e.affectsConfiguration('switchboard')) { update(); panel.post(); }
      if (e.affectsConfiguration('claudeCode.environmentVariables')) { panel.post(); }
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
      vscode.window.showErrorMessage(`Switchboard: ${(e as Error).message}`);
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
  return vscode.workspace.getConfiguration('switchboard');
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
  statusBar.text = `$(circle-filled) Claude: ${eff.label}${ws ? ' $(pinned)' : ''}`;
  statusBar.color = s.signedIn === false ? undefined : colorFor(eff.color, store.list().findIndex(a => a.id === eff.id)).hex;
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
    color: new vscode.ThemeColor(colorFor(acct.color, store.list().findIndex(a => a.id === acct.id)).ansi),
    env: { CLAUDE_CONFIG_DIR: dir ?? null } as { [k: string]: string | null },
    cwd: vscode.workspace.workspaceFolders?.[0]?.uri.fsPath,
  });
  const cmd = extraArgs ? `${claudeCmd()} ${extraArgs}` : claudeCmd();
  term.sendText(buildLaunchCommand(currentShell(), dir, cmd), true);
  term.show();
  running.set(term, acct.id);
  panel?.post();
  return term;
}

function signIn(acct: Account): void {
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
  void offerChatPanel(store.effective());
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
    case 'open': await openDefault(byId(m.id)); break;
    case 'openEffective': await openDefault(store.effective()); break;
    case 'openTerminal': openClaude(byId(m.id)); break;
    case 'openChat': await openInChat(byId(m.id)); break;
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
    case 'health': await checkHealth(); checkChatPanel(); break;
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

/**
 * Confirm which account the chat panel in this window really started with, by finding the
 * lock file Anthropic's extension writes under the account's folder. Only positive evidence
 * counts: a lock in ~/.claude proves nothing, because older versions always wrote it there.
 */
function checkChatPanel(): void {
  if (!chatSyncEnabled() || !claudeExtensionInstalled()) {
    chatCheck = { state: 'unknown' };
    return;
  }
  const accounts = store.list().filter(a => !a.isDefault);
  const folders = (vscode.workspace.workspaceFolders ?? []).map(f => f.uri.fsPath);
  const hit = findChatLock(accounts.map(a => a.dir), folders, activatedAt);
  const prev = chatCheck.state;
  const started = store.list().find(a => a.id === chatStartedWith);
  if (!hit) {
    chatCheck = { state: 'unknown' };
  } else if (started && !started.isDefault && path.resolve(hit.dir) === path.resolve(started.dir)) {
    chatCheck = { state: 'confirmed' };
  } else {
    const actual = accounts.find(a => path.resolve(a.dir) === path.resolve(hit.dir));
    chatCheck = { state: 'other', actualLabel: actual?.label ?? path.basename(hit.dir) };
  }
  if (chatCheck.state !== prev) { panel?.post(); }
}

/** The chat panel starts lazily, so keep looking for a few minutes after the window opens. */
function startChatCheck(): void {
  checkChatPanel();
  let tries = 0;
  chatCheckTimer = setInterval(() => {
    checkChatPanel();
    if (chatCheck.state !== 'unknown' || ++tries >= 60) {
      clearInterval(chatCheckTimer!);
      chatCheckTimer = undefined;
    }
  }, 5000);
  ctxRef.subscriptions.push({ dispose: () => chatCheckTimer && clearInterval(chatCheckTimer) });
}

const CHAT_OFFER_KEY = 'switchboard.chatPanelOffered';

/** After the first switch, offer once to make the chat panel follow accounts too. */
async function offerChatPanel(acct: Account): Promise<void> {
  if (chatSyncEnabled() || !claudeExtensionInstalled() || ctxRef.globalState.get<boolean>(CHAT_OFFER_KEY)) { return; }
  await ctxRef.globalState.update(CHAT_OFFER_KEY, true);
  const pick = await vscode.window.showInformationMessage(
    `Use "${acct.label}" in the Claude Code chat panel too? It will follow whichever account you pick here.`,
    'Turn On', 'Not Now',
  );
  if (pick !== 'Turn On') { return; }
  await toggleChatPanel();
  if (chatReloadPending) {
    const r = await vscode.window.showInformationMessage(
      `Reload the window to start the chat panel on "${acct.label}". Your conversations stay with each account.`,
      'Reload Window', 'Later',
    );
    if (r === 'Reload Window') { await vscode.commands.executeCommand('workbench.action.reloadWindow'); }
  }
}

// ---------- opening Claude in the chat panel ----------

const PENDING_CHAT_KEY = 'switchboard.pendingChatOpen';

/** Open with whatever the user picked as the default place (terminal or chat panel). */
async function openDefault(acct: Account): Promise<void> {
  if (cfg().get<string>('openIn', 'terminal') === 'chat' && claudeExtensionInstalled()) {
    await openInChat(acct);
  } else {
    openClaude(acct);
  }
}

/** Run the Claude Code extension's own open command. */
async function runChatOpen(): Promise<boolean> {
  const cmd = chatOpenCommand();
  if (!cmd) {
    vscode.window.showWarningMessage('Couldn\'t find the Claude Code chat panel\'s open command. Open it from the Claude icon in the activity bar.');
    return false;
  }
  await vscode.commands.executeCommand(cmd);
  return true;
}

/**
 * Open the Claude Code chat panel with `acct`. The chat panel uses one account per window and
 * picks it when the window starts, so a different account means: point it there, reload, and
 * open the chat once the window is back.
 */
async function openInChat(acct: Account): Promise<void> {
  if (!claudeExtensionInstalled()) {
    const pick = await vscode.window.showInformationMessage(
      'The Claude Code extension by Anthropic isn\'t installed. Install it to chat with Claude in a panel.',
      'Show Extension', 'Open in Terminal Instead',
    );
    if (pick === 'Show Extension') {
      await vscode.commands.executeCommand('workbench.extensions.search', '@id:anthropic.claude-code');
    } else if (pick === 'Open in Terminal Instead') {
      openClaude(acct);
    }
    return;
  }
  // Already running on this account (Default counts when we don't manage the setting).
  const readyNow = acct.id === chatStartedWith && (chatSyncEnabled() || acct.isDefault);
  if (readyNow) {
    if (store.effective().id !== acct.id) {
      await switchTo(acct, store.workspaceOverride() ? 'workspace' : 'global');
    }
    await runChatOpen();
    return;
  }
  const ws = store.workspaceOverride();
  const pinNote = ws && ws.id !== acct.id ? ` This workspace is pinned to "${ws.label}", so the pin moves to "${acct.label}".` : '';
  const pick = await vscode.window.showInformationMessage(
    `Open "${acct.label}" in the Claude Code chat panel?`,
    {
      modal: true,
      detail: `The chat panel uses one account per window, so VS Code reloads first and the chat opens when it's back. Your conversations stay with each account.${pinNote}`
        + (chatSyncEnabled() ? '' : ' This also turns on "Claude Code chat panel" so the chat follows your account from now on.'),
    },
    'Reload & Open',
  );
  if (pick !== 'Reload & Open') { return; }
  if (!chatSyncEnabled()) {
    await cfg().update('syncChatPanel', true, vscode.ConfigurationTarget.Global);
  }
  if (ws) { await store.setWorkspaceOverride(acct.id); } else { await store.setGlobalActive(acct.id); }
  await syncChatPanel('silent');
  await ctxRef.globalState.update(PENDING_CHAT_KEY, { id: acct.id, at: Date.now() });
  await vscode.commands.executeCommand('workbench.action.reloadWindow');
}

/** After a "Reload & Open", open the chat panel once the window is back on that account. */
function resumePendingChatOpen(): void {
  const p = ctxRef.globalState.get<{ id: string; at: number }>(PENDING_CHAT_KEY);
  if (!p) { return; }
  void ctxRef.globalState.update(PENDING_CHAT_KEY, undefined);
  const fresh = Date.now() - p.at < 3 * 60_000;
  if (!fresh || store.effective().id !== p.id || p.id !== chatStartedWith) { return; }
  setTimeout(() => { void runChatOpen(); }, 1200);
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
    checkChatPanel();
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
}

// ---------- commands ----------

async function addAccount(presetLabel?: string, presetColor?: string, signInNow = false): Promise<void> {
  const label = presetLabel ?? await vscode.window.showInputBox({
    title: 'Add Claude Code account',
    prompt: 'Name for this account (e.g. Work, Personal, Client A)',
    validateInput: validateLabel,
  });
  if (!label) { return; }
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
  if (pick.action === 'clearWs') { return switchTo(store.globalActive(), 'clearWorkspace'); }
  if (pick.account) {
    // In a pinned workspace, switching changes that workspace's account.
    await switchTo(pick.account, ws ? 'workspace' : 'global');
  }
}

async function removeAccount(item?: Target): Promise<void> {
  const acct = toAccount(item) ?? (await pickAccount('Remove which account?'));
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
  const items = cfg().get<string[]>('sharedItems', DEFAULT_SHARED_ITEMS);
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
  out.appendLine('Switchboard: health check');
  out.appendLine('=========================');
  await recheckCli();
  const v = cliVersion;
  out.appendLine(v ? `✔ Claude Code found: ${v}` : `✖ Could not run "${claudeCmd()} --version". Install Claude Code or set switchboard.claudeCommand.`);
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
    output = vscode.window.createOutputChannel('Switchboard');
    ctxRef.subscriptions.push(output);
  }
  return output;
}

function maybeShowFirstRun(): void {
  const key = 'switchboard.welcomed';
  if (ctxRef.globalState.get<boolean>(key)) { return; }
  void ctxRef.globalState.update(key, true);
  void openWalkthrough();
}
