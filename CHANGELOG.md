# Changelog

## 1.1.0

- Claude Code chat panel support is no longer beta. Anthropic now documents the `CLAUDE_CONFIG_DIR` entry it relies on.
- The card now shows which account the chat panel really started with, and warns with a reload button if it is still on another account.
- After your first switch, Switchboard offers once to make the chat panel follow your account.
- Always writes a full path for the chat panel, since it ignores `~` and relative paths.

## 1.0.1

- Corrected the author name to Radhey Mugdal.

## 1.0.0

First public release.

- Sidebar with account cards, the active account at the top, and an inline form for adding accounts.
- Switch from the sidebar, the status bar or `Ctrl+Alt+A` / `Cmd+Alt+A`.
- Per-account colors on cards, terminal tabs and the status bar.
- Pin an account to a workspace.
- Live sign-in detection: cards update as soon as the browser login finishes.
- Shared `CLAUDE.md`, commands, agents, skills and output styles across accounts.
- Problems shown on the affected card with a fix: Claude Code missing, same login on two accounts, hooks that hard-code `~/.claude`.
- Claude Code chat panel support (beta): asks once to reload when switching.
- Finds existing account folders automatically.
- Get Started walkthrough.
