# Claude Code Accounts

Sign in to multiple Claude Code accounts (for example Work and Personal) and switch between them in VS Code without logging out.

## How it works

Claude Code keeps its login, settings and history in a config folder (`~/.claude` by default) and reads the `CLAUDE_CONFIG_DIR` environment variable to use a different folder. This extension gives each account its own folder and launches Claude Code with the right one. It never reads, copies or uploads your login tokens.

- **Default** is your normal Claude Code setup (`~/.claude`). It's always there.
- Every other account gets its own folder under `~/.claude-accounts/<name>`.

## Features

- **Accounts sidebar**: shows each account, its signed-in email and which one is active. Click an account to open Claude Code with it.
- **Status bar switcher**: `Claude: Work` sits in the bottom bar. Click it to switch.
- **Run accounts side by side**: open one terminal per account at the same time.
- **Active account in every terminal**: new VS Code terminals get `CLAUDE_CONFIG_DIR` for the active account, so typing `claude` anywhere uses it. You can turn this off.
- **Per-workspace account**: pin an account to one project (right-click → *Use Account for This Workspace*).
- **Shared setup**: links `CLAUDE.md`, `commands/`, `agents/`, `skills/` and `output-styles/` from `~/.claude` into each account, so your setup is the same everywhere. Logins, history and `settings.json` stay separate.
- **Health check**: confirms Claude Code is installed, shows each account's status, warns about hooks that hard-code `~/.claude` (those would leak into the Default account) and flags the same login being used on two profiles.
- **Copy launch command**: get the exact command to use the account in an external terminal.
- Works with bash, zsh, fish, PowerShell and cmd.

## Quick start

1. Install Claude Code (`claude` must be on your PATH, or set `claudeAccounts.claudeCommand`).
2. Click the **Claude Accounts** icon in the activity bar, then **+ Add Account**, then name it.
3. Choose **Sign In**. A terminal opens; finish the browser login with your other Claude account.
4. Switch accounts from the status bar or the sidebar.

## Settings

| Setting | Default | What it does |
|---|---|---|
| `claudeAccounts.profilesRoot` | `~/.claude-accounts` | Where account folders are created |
| `claudeAccounts.claudeCommand` | `claude` | Command used to start Claude Code |
| `claudeAccounts.applyToAllTerminals` | `true` | Set the active account in every new terminal |
| `claudeAccounts.sharedSource` | `~/.claude` | Where shared items are linked from |
| `claudeAccounts.sharedItems` | `CLAUDE.md, commands, agents, skills, output-styles` | What gets shared |
| `claudeAccounts.autoSyncShared` | `true` | Link shared items when an account is created |

## Notes

- **Terminal-based.** This extension switches the account used by the `claude` CLI in VS Code terminals. Anthropic's own Claude Code VS Code panel runs separately and may keep using its own login.
- **Hooks.** If your hooks use paths like `~/.claude/hooks/x.sh`, change them to `$CLAUDE_CONFIG_DIR/hooks/x.sh`.
- **macOS.** Login tokens are stored in Keychain. Removing an account folder doesn't remove its Keychain entry, so run `/logout` in that account first.
- **Windows.** Folders are shared with junctions. Sharing a single file falls back to a copy if symlinks aren't allowed. Use a recent Claude Code version (older ones ignored `CLAUDE_CONFIG_DIR` for `.claude.json` on Windows).
- **Terms.** Use accounts you own, for example separating work and personal use. Each account is subject to Anthropic's terms. This tool switches only when you ask it to, and it isn't designed to get around usage limits.

## Build from source

```bash
npm install
npm test          # compiles + runs unit tests
npx vsce package  # produces claude-code-accounts-<version>.vsix
```

Install the `.vsix`: VS Code → Extensions → `…` → *Install from VSIX…*
