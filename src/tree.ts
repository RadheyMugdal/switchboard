import * as vscode from 'vscode';
import { Account, AccountStore, readStatus } from './accounts';

export class AccountItem extends vscode.TreeItem {
  constructor(public readonly account: Account, store: AccountStore) {
    super(account.label, vscode.TreeItemCollapsibleState.None);
    const effective = store.effective();
    const globalActive = store.globalActive();
    const wsOverride = store.workspaceOverride();
    const isEffective = effective.id === account.id;
    const status = readStatus(account);

    const parts: string[] = [];
    if (status.signedIn === true) {
      parts.push(status.email ?? 'signed in');
    } else if (status.signedIn === false) {
      parts.push('not signed in');
    } else {
      parts.push('status unknown');
    }
    if (wsOverride?.id === account.id) {
      parts.push('· this workspace');
    } else if (globalActive.id === account.id) {
      parts.push('· active');
    }
    this.description = parts.join(' ');

    this.iconPath = isEffective
      ? new vscode.ThemeIcon('pass-filled', new vscode.ThemeColor('charts.green'))
      : status.signedIn === true
        ? new vscode.ThemeIcon('account')
        : new vscode.ThemeIcon('circle-large-outline', new vscode.ThemeColor('disabledForeground'));

    const md = new vscode.MarkdownString(undefined, true);
    md.appendMarkdown(`**${account.label}**${account.isDefault ? ' _(default Claude Code setup)_' : ''}\n\n`);
    if (status.email) { md.appendMarkdown(`$(mail) ${status.email}\n\n`); }
    if (status.organization) { md.appendMarkdown(`$(organization) ${status.organization}\n\n`); }
    md.appendMarkdown(`$(folder) \`${account.dir}\`\n\n`);
    md.appendMarkdown(isEffective ? '$(check) New terminals in this window use this account.' : 'Click to open Claude Code with this account.');
    this.tooltip = md;

    const base = account.isDefault ? 'account.default' : 'account';
    this.contextValue = globalActive.id === account.id ? `${base}.active` : base;
    this.command = { command: 'claudeAccounts.openTerminalFor', title: 'Open Claude Code', arguments: [this] };
  }
}

export class AccountsTree implements vscode.TreeDataProvider<AccountItem> {
  private readonly _onDidChange = new vscode.EventEmitter<void>();
  readonly onDidChangeTreeData = this._onDidChange.event;

  constructor(private readonly store: AccountStore) {
    store.onDidChange(() => this._onDidChange.fire());
  }

  getTreeItem(e: AccountItem): vscode.TreeItem {
    return e;
  }

  getChildren(): AccountItem[] {
    return this.store.list().map(a => new AccountItem(a, this.store));
  }
}
