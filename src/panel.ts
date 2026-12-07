import * as vscode from 'vscode';
import * as crypto from 'crypto';
import { AccountStore, readStatus } from './accounts';
import { PALETTE, colorFor } from './colors';

export interface PanelAccount {
  id: string;
  label: string;
  initials: string;
  color: string;
  colorKey: string;
  email?: string;
  organization?: string;
  signedIn: boolean | 'unknown';
  isDefault: boolean;
  isGlobalActive: boolean;
  isWorkspace: boolean;
  isEffective: boolean;
  running: number;
  dir: string;
}

export interface ChatPanelState {
  installed: boolean;
  enabled: boolean;
  pendingReload: boolean;
  /** What the lock-file check found: confirmed, another account, or not known yet. */
  check: 'confirmed' | 'other' | 'unknown';
  /** Label of the account the chat panel is actually on, when check is 'other'. */
  actualLabel?: string;
  /** Where "Open Claude Code" goes by default. */
  openIn: 'terminal' | 'chat';
}

export interface HealthState {
  cli: 'ok' | 'missing' | 'checking';
  cliVersion: string;
  pendingSignIn: string[];
  issues: Record<string, { text: string; action?: { label: string; type: string } }[]>;
}

export interface PanelState {
  accounts: PanelAccount[];
  health: HealthState;
  chat: ChatPanelState;
  hasWorkspace: boolean;
  palette: { key: string; name: string; hex: string }[];
  suggestedColor: string;
}

export type PanelMessage =
  | { type: 'ready' }
  | { type: 'open' | 'openTerminal' | 'openChat' | 'signIn' | 'makeActive' | 'setWorkspace' | 'rename' | 'remove' | 'copy' | 'reveal'; id: string }
  | { type: 'clearWorkspace' | 'switch' | 'sync' | 'health' | 'settings' | 'openEffective' | 'toggleChatPanel' | 'reload' | 'recheckCli' | 'installCli' | 'walkthrough' }
  | { type: 'openSettingsJson'; id: string }
  | { type: 'add'; label: string; color: string }
  | { type: 'setColor'; id: string; color: string };

export function initials(label: string): string {
  const words = label.trim().split(/\s+/).filter(Boolean);
  const s = words.length > 1 ? words[0][0] + words[1][0] : (words[0] ?? '?').slice(0, 2);
  return s.toUpperCase();
}

export class AccountsPanel implements vscode.WebviewViewProvider {
  public static readonly viewId = 'switchboard.panel';
  private view?: vscode.WebviewView;

  constructor(
    private readonly extUri: vscode.Uri,
    private readonly store: AccountStore,
    private readonly runningCount: (id: string) => number,
    private readonly onMessage: (m: PanelMessage) => Promise<void> | void,
    private readonly chatState: () => ChatPanelState,
    private readonly healthState: () => HealthState,
  ) {
    store.onDidChange(() => this.post());
  }

  resolveWebviewView(view: vscode.WebviewView): void {
    this.view = view;
    const media = vscode.Uri.joinPath(this.extUri, 'media');
    view.webview.options = { enableScripts: true, localResourceRoots: [media] };
    view.webview.html = this.html(view.webview);
    view.webview.onDidReceiveMessage(async (m: PanelMessage) => {
      if (m.type === 'ready') {
        this.post();
        return;
      }
      try {
        await this.onMessage(m);
      } catch (e) {
        vscode.window.showErrorMessage(`Switchboard: ${(e as Error).message}`);
      }
    });
    view.onDidChangeVisibility(() => { if (view.visible) { this.post(); } });
  }

  /** Ask the panel to show the inline "add account" form. */
  showAddForm(): void {
    void this.view?.webview.postMessage({ type: 'showAdd' });
  }

  post(): void {
    if (!this.view) {
      return;
    }
    void this.view.webview.postMessage({ type: 'state', state: this.state() });
  }

  state(): PanelState {
    const eff = this.store.effective();
    const glob = this.store.globalActive();
    const ws = this.store.workspaceOverride();
    const list = this.store.list();
    const accounts = list.map((a, i): PanelAccount => {
      const s = readStatus(a);
      const c = colorFor(a.color, i);
      return {
        id: a.id,
        label: a.label,
        initials: initials(a.label),
        color: c.hex,
        colorKey: c.key,
        email: s.email,
        organization: s.organization,
        signedIn: s.signedIn,
        isDefault: !!a.isDefault,
        isGlobalActive: glob.id === a.id,
        isWorkspace: ws?.id === a.id,
        isEffective: eff.id === a.id,
        running: this.runningCount(a.id),
        dir: a.dir,
      };
    });
    const used = list.map((a, i) => colorFor(a.color, i).key);
    return {
      accounts,
      chat: this.chatState(),
      health: this.healthState(),
      hasWorkspace: !!vscode.workspace.workspaceFolders?.length,
      palette: PALETTE.map(({ key, name, hex }) => ({ key, name, hex })),
      suggestedColor: (PALETTE.find(p => !used.includes(p.key)) ?? PALETTE[0]).key,
    };
  }

  private html(webview: vscode.Webview): string {
    const nonce = crypto.randomBytes(16).toString('base64');
    const css = webview.asWebviewUri(vscode.Uri.joinPath(this.extUri, 'media', 'panel.css'));
    const js = webview.asWebviewUri(vscode.Uri.joinPath(this.extUri, 'media', 'panel.js'));
    return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src ${webview.cspSource}; script-src 'nonce-${nonce}'; img-src ${webview.cspSource} data:;">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<link rel="stylesheet" href="${css}">
<title>Switchboard</title>
</head>
<body>
<div id="app" aria-live="polite"></div>
<script nonce="${nonce}" src="${js}"></script>
</body>
</html>`;
  }
}
