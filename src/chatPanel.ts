import * as vscode from 'vscode';
import * as path from 'path';
import { Account } from './accounts';

/**
 * Bridge to Anthropic's Claude Code extension (the chat panel).
 *
 * That extension reads `claudeCode.environmentVariables`, an array of
 * { name, value } objects, when it starts Claude Code. We manage only the
 * CLAUDE_CONFIG_DIR entry in that array and leave everything else untouched.
 * The panel reads the setting when it starts, so a window reload is needed.
 * Anthropic documents this entry and applies it only when the value is an absolute path
 * (no ~, nothing relative), so we always write a fully resolved path.
 */

export const CLAUDE_EXT_IDS = ['anthropic.claude-code'];
const KEY = 'environmentVariables';
const VAR = 'CLAUDE_CONFIG_DIR';

interface EnvEntry { name: string; value: string }

export function claudeExtensionInstalled(): boolean {
  return CLAUDE_EXT_IDS.some(id => !!vscode.extensions.getExtension(id));
}

function readAt(target: vscode.ConfigurationTarget): EnvEntry[] | undefined {
  const info = vscode.workspace.getConfiguration('claudeCode').inspect<EnvEntry[]>(KEY);
  const v = target === vscode.ConfigurationTarget.Global ? info?.globalValue : info?.workspaceValue;
  return Array.isArray(v) ? v.filter(e => e && typeof e.name === 'string') : undefined;
}

async function writeAt(target: vscode.ConfigurationTarget, entries: EnvEntry[] | undefined): Promise<void> {
  await vscode.workspace.getConfiguration('claudeCode').update(KEY, entries && entries.length ? entries : undefined, target);
}

/** Current CLAUDE_CONFIG_DIR the chat panel would get ('' = not set). */
export function currentChatDir(): string {
  for (const t of [vscode.ConfigurationTarget.Workspace, vscode.ConfigurationTarget.Global]) {
    const e = readAt(t)?.find(x => x.name === VAR);
    if (e) { return e.value; }
  }
  return '';
}

/**
 * Point the chat panel at `acct`. Returns true if a setting actually changed.
 * @param workspaceScoped write to workspace settings (per-workspace account) instead of user settings.
 */
export async function applyToChatPanel(acct: Account, workspaceScoped: boolean): Promise<boolean> {
  const want = acct.isDefault ? '' : path.resolve(acct.dir);
  if (want && !path.isAbsolute(want)) { throw new Error(`"${acct.dir}" is not an absolute path`); }
  const hasWs = !!vscode.workspace.workspaceFolders?.length;
  const primary = workspaceScoped && hasWs ? vscode.ConfigurationTarget.Workspace : vscode.ConfigurationTarget.Global;
  let changed = false;

  // A stale workspace-level value would win over the user-level one: clear it
  // when this workspace no longer has its own account.
  if (primary === vscode.ConfigurationTarget.Global && hasWs) {
    const ws = readAt(vscode.ConfigurationTarget.Workspace);
    if (ws?.some(e => e.name === VAR)) {
      await writeAt(vscode.ConfigurationTarget.Workspace, ws.filter(e => e.name !== VAR));
      changed = true;
    }
  }

  const list = readAt(primary) ?? [];
  const current = list.find(e => e.name === VAR)?.value ?? '';
  if (current !== want) {
    const next = list.filter(e => e.name !== VAR);
    if (want) { next.push({ name: VAR, value: want }); }
    await writeAt(primary, next);
    changed = true;
  }
  return changed;
}

/** Remove our entry everywhere (used when the feature is turned off). */
export async function removeFromChatPanel(): Promise<boolean> {
  let changed = false;
  const targets = [vscode.ConfigurationTarget.Global];
  if (vscode.workspace.workspaceFolders?.length) { targets.push(vscode.ConfigurationTarget.Workspace); }
  for (const t of targets) {
    const list = readAt(t);
    if (list?.some(e => e.name === VAR)) {
      await writeAt(t, list.filter(e => e.name !== VAR));
      changed = true;
    }
  }
  return changed;
}

/**
 * Find the Claude Code extension's own "open" command, by reading its manifest rather than
 * hard-coding ids (they have changed between versions). Follows its `preferredLocation`
 * setting: `sidebar` opens in the side bar, anything else in an editor tab.
 */
export function chatOpenCommand(): string | undefined {
  const ext = CLAUDE_EXT_IDS.map(id => vscode.extensions.getExtension(id)).find(Boolean);
  if (!ext) { return undefined; }
  const cmds: { command?: string; title?: string }[] = ext.packageJSON?.contributes?.commands ?? [];
  const find = (re: RegExp) => cmds.find(c => typeof c.command === 'string' && re.test(c.title ?? ''))?.command;
  const tab = find(/open in new tab/i);
  const side = find(/open in side ?bar/i);
  const prefersSidebar = vscode.workspace.getConfiguration('claudeCode').get<string>('preferredLocation') === 'sidebar';
  const ids = cmds.map(c => c.command);
  const fallbackSide = ids.includes('claude-vscode.sidebar.open') ? 'claude-vscode.sidebar.open' : undefined;
  const fallbackTab = ids.includes('claude-vscode.editor.open') ? 'claude-vscode.editor.open' : undefined;
  return prefersSidebar
    ? side ?? fallbackSide ?? tab ?? fallbackTab
    : tab ?? fallbackTab ?? side ?? fallbackSide;
}
