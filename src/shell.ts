/**
 * Builds the text we send into a terminal to launch Claude Code with a given
 * config directory. Pure functions so they can be unit-tested without VS Code.
 *
 * Why not rely only on the terminal's `env` option? When "applyToAllTerminals"
 * is on, VS Code's environment-variable collection overrides the env we pass,
 * so a terminal for a non-active account would silently get the active one.
 * Setting the variable explicitly in the command line makes every launch exact.
 */

export type ShellKind = 'posix' | 'fish' | 'powershell' | 'cmd';

export function detectShell(shellPath: string | undefined, platform: NodeJS.Platform): ShellKind {
  const s = (shellPath || '').toLowerCase();
  const base = s.split(/[\\/]/).pop() || '';
  if (base.includes('pwsh') || base.includes('powershell')) {
    return 'powershell';
  }
  if (base === 'cmd.exe' || base === 'cmd') {
    return 'cmd';
  }
  if (base.includes('fish')) {
    return 'fish';
  }
  if (base.includes('bash') || base.includes('zsh') || base === 'sh' || base.includes('dash') || base.includes('ksh')) {
    return 'posix';
  }
  // Unknown: Windows defaults to PowerShell, everything else to POSIX.
  return platform === 'win32' ? 'powershell' : 'posix';
}

function quotePosix(v: string): string {
  return `'${v.replace(/'/g, `'\\''`)}'`;
}

function quotePwsh(v: string): string {
  return `'${v.replace(/'/g, "''")}'`;
}

/**
 * @param configDir directory to use, or undefined for the default account
 *                  (meaning CLAUDE_CONFIG_DIR must be UNSET).
 * @param claudeCmd command to run, e.g. "claude" or "claude /login".
 */
export function buildLaunchCommand(kind: ShellKind, configDir: string | undefined, claudeCmd: string): string {
  switch (kind) {
    case 'powershell':
      return configDir
        ? `$env:CLAUDE_CONFIG_DIR = ${quotePwsh(configDir)}; ${claudeCmd}`
        : `Remove-Item Env:CLAUDE_CONFIG_DIR -ErrorAction SilentlyContinue; ${claudeCmd}`;
    case 'cmd':
      return configDir
        ? `set "CLAUDE_CONFIG_DIR=${configDir}" && ${claudeCmd}`
        : `set "CLAUDE_CONFIG_DIR=" && ${claudeCmd}`;
    case 'fish':
      return configDir
        ? `set -gx CLAUDE_CONFIG_DIR ${quotePosix(configDir)}; ${claudeCmd}`
        : `set -e CLAUDE_CONFIG_DIR; ${claudeCmd}`;
    case 'posix':
    default:
      return configDir
        ? `export CLAUDE_CONFIG_DIR=${quotePosix(configDir)}; ${claudeCmd}`
        : `unset CLAUDE_CONFIG_DIR; ${claudeCmd}`;
  }
}
