import * as vscode from 'vscode';
import * as fs from 'fs';
import * as path from 'path';
import * as os from 'os';
import { defaultConfigDir, expandHome, slugify } from './paths';

export interface Account {
  id: string;
  label: string;
  /** Absolute config dir. For the default account this is ~/.claude. */
  dir: string;
  /** Default account = Claude Code's normal setup; CLAUDE_CONFIG_DIR is left unset. */
  isDefault?: boolean;
<<<<<<< HEAD
  /** Palette key, see colors.ts */
  color?: string;
=======
>>>>>>> 00f0bf0a5a8ec3c435c4eee430b26f134982da70
  createdAt: number;
}

export interface AccountStatus {
  signedIn: boolean | 'unknown';
  email?: string;
  organization?: string;
  plan?: string;
}

<<<<<<< HEAD
const ACCOUNTS_KEY = 'switchboard.accounts';
const ACTIVE_KEY = 'switchboard.activeId';
const WORKSPACE_KEY = 'switchboard.workspaceAccountId';
=======
const ACCOUNTS_KEY = 'claudeAccounts.accounts';
const ACTIVE_KEY = 'claudeAccounts.activeId';
const WORKSPACE_KEY = 'claudeAccounts.workspaceAccountId';
>>>>>>> 00f0bf0a5a8ec3c435c4eee430b26f134982da70
export const DEFAULT_ID = 'default';

export class AccountStore {
  private readonly _onDidChange = new vscode.EventEmitter<void>();
  readonly onDidChange = this._onDidChange.event;

  constructor(private readonly ctx: vscode.ExtensionContext) {
    this.ensureDefault();
  }

  private ensureDefault(): void {
    const list = this.rawList();
    if (!list.some(a => a.id === DEFAULT_ID)) {
      list.unshift({ id: DEFAULT_ID, label: 'Default', dir: defaultConfigDir(), isDefault: true, createdAt: Date.now() });
      void this.ctx.globalState.update(ACCOUNTS_KEY, list);
    }
  }

  private rawList(): Account[] {
    return [...(this.ctx.globalState.get<Account[]>(ACCOUNTS_KEY) ?? [])];
  }

  list(): Account[] {
    return this.rawList();
  }

  get(id: string | undefined): Account | undefined {
    return id ? this.rawList().find(a => a.id === id) : undefined;
  }

  /** Account chosen globally (across all workspaces). */
  globalActive(): Account {
    return this.get(this.ctx.globalState.get<string>(ACTIVE_KEY)) ?? this.get(DEFAULT_ID)!;
  }

  /** Workspace override, if one is set and still exists. */
  workspaceOverride(): Account | undefined {
    return this.get(this.ctx.workspaceState.get<string>(WORKSPACE_KEY));
  }

  /** What new terminals in this window should use. */
  effective(): Account {
    return this.workspaceOverride() ?? this.globalActive();
  }

  async setGlobalActive(id: string): Promise<void> {
    await this.ctx.globalState.update(ACTIVE_KEY, id);
    this._onDidChange.fire();
  }

  async setWorkspaceOverride(id: string | undefined): Promise<void> {
    await this.ctx.workspaceState.update(WORKSPACE_KEY, id);
    this._onDidChange.fire();
  }

  profilesRoot(): string {
<<<<<<< HEAD
    const cfg = vscode.workspace.getConfiguration('switchboard');
    return expandHome(cfg.get<string>('profilesRoot') || '~/.claude-accounts');
  }

  async create(label: string, color?: string): Promise<Account> {
=======
    const cfg = vscode.workspace.getConfiguration('claudeAccounts');
    return expandHome(cfg.get<string>('profilesRoot') || '~/.claude-accounts');
  }

  async create(label: string): Promise<Account> {
>>>>>>> 00f0bf0a5a8ec3c435c4eee430b26f134982da70
    const list = this.rawList();
    if (list.some(a => a.label.toLowerCase() === label.toLowerCase())) {
      throw new Error(`An account named "${label}" already exists.`);
    }
    const root = this.profilesRoot();
    let slug = slugify(label);
    let dir = path.join(root, slug);
    let n = 2;
    while (fs.existsSync(dir) || list.some(a => a.dir === dir)) {
      dir = path.join(root, `${slug}-${n++}`);
    }
    await fs.promises.mkdir(dir, { recursive: true, mode: 0o700 });
<<<<<<< HEAD
    const acct: Account = { id: `${path.basename(dir)}-${Date.now().toString(36)}`, label, dir, color, createdAt: Date.now() };
=======
    const acct: Account = { id: `${path.basename(dir)}-${Date.now().toString(36)}`, label, dir, createdAt: Date.now() };
>>>>>>> 00f0bf0a5a8ec3c435c4eee430b26f134982da70
    list.push(acct);
    await this.ctx.globalState.update(ACCOUNTS_KEY, list);
    this._onDidChange.fire();
    return acct;
  }

<<<<<<< HEAD
  /** Register folders under the profiles root that aren't in the list yet (e.g. after reinstalling). */
  async discoverExisting(): Promise<Account[]> {
    const root = this.profilesRoot();
    let names: string[] = [];
    try {
      names = (await fs.promises.readdir(root, { withFileTypes: true })).filter(d => d.isDirectory()).map(d => d.name);
    } catch {
      return [];
    }
    const list = this.rawList();
    const added: Account[] = [];
    for (const name of names) {
      const dir = path.join(root, name);
      if (list.some(a => path.resolve(a.dir) === path.resolve(dir))) { continue; }
      // Only folders that look like Claude Code config dirs.
      const looksRight = ['.claude.json', '.credentials.json', 'settings.json', 'projects'].some(f => fs.existsSync(path.join(dir, f)));
      if (!looksRight) { continue; }
      let label = name.replace(/[-_]+/g, ' ').replace(/\b\w/g, c => c.toUpperCase());
      let n = 2;
      while (list.some(a => a.label.toLowerCase() === label.toLowerCase())) { label = `${label} ${n++}`; }
      const acct: Account = { id: `${name}-${Date.now().toString(36)}`, label, dir, createdAt: Date.now() };
      list.push(acct);
      added.push(acct);
    }
    if (added.length) {
      await this.ctx.globalState.update(ACCOUNTS_KEY, list);
      this._onDidChange.fire();
    }
    return added;
  }

=======
>>>>>>> 00f0bf0a5a8ec3c435c4eee430b26f134982da70
  async rename(id: string, label: string): Promise<void> {
    const list = this.rawList();
    if (list.some(a => a.id !== id && a.label.toLowerCase() === label.toLowerCase())) {
      throw new Error(`An account named "${label}" already exists.`);
    }
    const a = list.find(x => x.id === id);
    if (!a) {
      return;
    }
    a.label = label;
    await this.ctx.globalState.update(ACCOUNTS_KEY, list);
    this._onDidChange.fire();
  }

<<<<<<< HEAD
  async setColor(id: string, color: string): Promise<void> {
    const list = this.rawList();
    const a = list.find(x => x.id === id);
    if (!a) {
      return;
    }
    a.color = color;
    await this.ctx.globalState.update(ACCOUNTS_KEY, list);
    this._onDidChange.fire();
  }

=======
>>>>>>> 00f0bf0a5a8ec3c435c4eee430b26f134982da70
  async remove(id: string, deleteFolder: boolean): Promise<void> {
    if (id === DEFAULT_ID) {
      throw new Error('The default account cannot be removed.');
    }
    const list = this.rawList();
    const a = list.find(x => x.id === id);
    if (!a) {
      return;
    }
    if (deleteFolder) {
      // Safety: only ever delete folders inside our profiles root.
      const root = path.resolve(this.profilesRoot()) + path.sep;
      if (!path.resolve(a.dir).startsWith(root)) {
        throw new Error(`Refusing to delete ${a.dir}: it is outside ${root}`);
      }
      await fs.promises.rm(a.dir, { recursive: true, force: true });
    }
    await this.ctx.globalState.update(ACCOUNTS_KEY, list.filter(x => x.id !== id));
    if (this.ctx.globalState.get<string>(ACTIVE_KEY) === id) {
      await this.ctx.globalState.update(ACTIVE_KEY, DEFAULT_ID);
    }
    if (this.ctx.workspaceState.get<string>(WORKSPACE_KEY) === id) {
      await this.ctx.workspaceState.update(WORKSPACE_KEY, undefined);
    }
    this._onDidChange.fire();
  }

  refresh(): void {
    this._onDidChange.fire();
  }
}

/**
 * Read sign-in status without touching tokens. Claude Code records the signed-in
 * account (email/org) in .claude.json; tokens live in .credentials.json (Linux/
 * Windows) or the OS keychain (macOS). We only read the non-secret profile info
 * and check whether the credentials file exists.
 */
export function readStatus(acct: Account): AccountStatus {
  const stateFile = acct.isDefault
    ? path.join(os.homedir(), '.claude.json')
    : path.join(acct.dir, '.claude.json');
  const credFile = path.join(acct.dir, '.credentials.json');
  let email: string | undefined;
  let organization: string | undefined;
  let plan: string | undefined;
  let hasOauth = false;
  try {
    const json = JSON.parse(fs.readFileSync(stateFile, 'utf8'));
    const o = json?.oauthAccount;
    if (o && typeof o === 'object') {
      hasOauth = true;
      email = typeof o.emailAddress === 'string' ? o.emailAddress : undefined;
      organization = typeof o.organizationName === 'string' ? o.organizationName : undefined;
      const billing = typeof o.billingType === 'string' ? o.billingType : undefined;
      plan = billing;
    }
  } catch {
    /* not signed in yet or unreadable */
  }
  const hasCred = fs.existsSync(credFile);
  if (hasOauth || hasCred) {
    return { signedIn: true, email, organization, plan };
  }
  if (!fs.existsSync(stateFile)) {
    return { signedIn: false };
  }
  return { signedIn: 'unknown' };
}
