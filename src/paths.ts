import * as os from 'os';
import * as path from 'path';

/** Expand a leading ~ and environment-free relative bits into an absolute path. */
export function expandHome(p: string): string {
  if (!p) {
    return p;
  }
  if (p === '~') {
    return os.homedir();
  }
  if (p.startsWith('~/') || p.startsWith('~\\')) {
    return path.join(os.homedir(), p.slice(2));
  }
  return path.resolve(p);
}

/** Default Claude Code config directory (used when CLAUDE_CONFIG_DIR is not set). */
export function defaultConfigDir(): string {
  return path.join(os.homedir(), '.claude');
}

/** Turn a label into a safe folder name. */
export function slugify(label: string): string {
  const s = label
    .normalize('NFKD')
    .replace(/[^\w\s-]/g, '')
    .trim()
    .toLowerCase()
    .replace(/[\s_]+/g, '-')
    .replace(/-+/g, '-');
  return s || 'account';
}
