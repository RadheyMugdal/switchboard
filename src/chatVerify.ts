import * as fs from 'fs';
import * as path from 'path';

/**
 * Works out which account folder the Claude Code chat panel in THIS window started with.
 *
 * Anthropic's extension writes a lock file for its IDE connection on every activation, at
 * `<config dir>/ide/<port>.lock`, and puts it under CLAUDE_CONFIG_DIR when that is set. The file
 * records the process id of the extension host, which is the same process we run in.
 *
 * We only read `pid` and `workspaceFolders` from it. The file also holds an auth token; we never
 * read that field, keep it, log it or send it anywhere.
 */

export interface LockMatch {
  /** Account config folder whose ide/ folder holds a lock file for this window. */
  dir: string;
}

interface LockInfo { pid?: unknown; workspaceFolders?: unknown }

function readLock(file: string): LockInfo | undefined {
  try {
    const raw = JSON.parse(fs.readFileSync(file, 'utf8')) as Record<string, unknown>;
    return { pid: raw.pid, workspaceFolders: raw.workspaceFolders };
  } catch {
    return undefined;
  }
}

function samePath(a: string, b: string): boolean {
  const norm = (p: string) => path.resolve(p).replace(/[\\/]+$/, '');
  return process.platform === 'win32' ? norm(a).toLowerCase() === norm(b).toLowerCase() : norm(a) === norm(b);
}

/**
 * Look through each account's `ide/` folder for a lock file written by this window.
 * A lock with our process id is a sure match. If none has it (the extension can run in a
 * separate host), fall back to a lock for the same workspace written since `since`.
 */
export function findChatLock(dirs: string[], folders: string[], since: number, pid = process.pid): LockMatch | undefined {
  let fallback: LockMatch | undefined;
  for (const dir of dirs) {
    const ide = path.join(dir, 'ide');
    let names: string[];
    try { names = fs.readdirSync(ide).filter(n => n.endsWith('.lock')); } catch { continue; }
    for (const name of names) {
      const file = path.join(ide, name);
      const info = readLock(file);
      if (!info) { continue; }
      if (info.pid === pid) { return { dir }; }
      if (!fallback && folders.length && Array.isArray(info.workspaceFolders)) {
        const theirs = info.workspaceFolders.filter((f): f is string => typeof f === 'string');
        let fresh = false;
        try { fresh = fs.statSync(file).mtimeMs >= since; } catch { /* gone */ }
        if (fresh && folders.some(f => theirs.some(t => samePath(f, t)))) { fallback = { dir }; }
      }
    }
  }
  return fallback;
}
