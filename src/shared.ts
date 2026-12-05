import * as fs from 'fs';
import * as path from 'path';
import { exec } from 'child_process';
import { Account } from './accounts';
import { expandHome } from './paths';

export interface LinkResult {
  linked: string[];
  copied: string[];
  skipped: { item: string; reason: string }[];
}

/**
 * Link shared items (CLAUDE.md, commands/, agents/, …) from the source folder into
 * an account folder, so every account has the same setup. Credentials, history
 * and settings are never linked. Existing real files in the account are left alone.
 */
export async function linkShared(acct: Account, sourceDir: string, items: string[]): Promise<LinkResult> {
  const res: LinkResult = { linked: [], copied: [], skipped: [] };
  const src = expandHome(sourceDir);
  if (acct.isDefault || path.resolve(src) === path.resolve(acct.dir)) {
    return res;
  }
  const forbidden = new Set(['.credentials.json', '.claude.json', 'settings.json', 'settings.local.json', 'projects', 'todos', 'statsig', 'history.jsonl', 'shell-snapshots']);
  for (const item of items) {
    if (!item || item.includes('..') || path.isAbsolute(item)) {
      res.skipped.push({ item, reason: 'invalid name' });
      continue;
    }
    if (forbidden.has(item)) {
      res.skipped.push({ item, reason: 'account-specific, never shared' });
      continue;
    }
    const from = path.join(src, item);
    const to = path.join(acct.dir, item);
    let st: fs.Stats;
    try {
      st = await fs.promises.stat(from);
    } catch {
      res.skipped.push({ item, reason: 'not found in source' });
      continue;
    }
    try {
      const existing = await fs.promises.lstat(to);
      if (existing.isSymbolicLink()) {
        const target = await fs.promises.readlink(to);
        if (path.resolve(path.dirname(to), target) === path.resolve(from)) {
          res.linked.push(item);
          continue;
        }
        await fs.promises.unlink(to);
      } else {
        res.skipped.push({ item, reason: 'account already has its own copy' });
        continue;
      }
    } catch {
      /* does not exist — good */
    }
    try {
      const type = st.isDirectory() ? (process.platform === 'win32' ? 'junction' : 'dir') : 'file';
      await fs.promises.symlink(from, to, type);
      res.linked.push(item);
    } catch (e) {
      // Windows without Developer Mode can't symlink files: fall back to a copy.
      if (st.isFile()) {
        await fs.promises.copyFile(from, to);
        res.copied.push(item);
      } else {
        res.skipped.push({ item, reason: (e as Error).message });
      }
    }
  }
  return res;
}

export interface HealthIssue {
  level: 'error' | 'warning' | 'info';
  message: string;
}

/** Look for hooks/settings that hard-code ~/.claude and would leak across accounts. */
export function checkAccount(acct: Account): HealthIssue[] {
  const issues: HealthIssue[] = [];
  if (!acct.isDefault && !fs.existsSync(acct.dir)) {
    issues.push({ level: 'error', message: `Config folder is missing: ${acct.dir}` });
    return issues;
  }
  if (acct.isDefault) {
    return issues;
  }
  const settings = path.join(acct.dir, 'settings.json');
  if (fs.existsSync(settings)) {
    const text = fs.readFileSync(settings, 'utf8');
    const home = expandHome('~').replace(/\\/g, '\\\\');
    const patterns = [/~\/\.claude\//, /\$HOME\/\.claude\//, /%USERPROFILE%\\\\\.claude/, new RegExp(escapeRe(home) + '[\\\\/]+\\.claude[\\\\/]')];
    if (patterns.some(p => p.test(text))) {
      issues.push({
        level: 'warning',
        message: 'settings.json hard-codes ~/.claude (e.g. in hooks). Those hooks will read/write the Default account. Use $CLAUDE_CONFIG_DIR instead.',
      });
    }
  }
  return issues;
}

function escapeRe(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function claudeVersion(cmd: string): Promise<string | undefined> {
  return new Promise(resolve => {
    exec(`${cmd} --version`, { timeout: 15000, windowsHide: true }, (err, stdout) => {
      resolve(err ? undefined : stdout.trim());
    });
  });
}
