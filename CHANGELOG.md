# Changelog

## 1.1.1

- Same as 1.1.0, rebuilt so it installs over the earlier 1.1.0 test build.

## 1.1.0

- **Open in Claude Code chat:** every account can now open in Anthropic's Claude Code chat panel as well as a terminal, from the chat button in the top card or an account's ⋯ menu. Picking another account reloads the window once and opens the chat when it's back.
- New setting **Switchboard: Open In** (`terminal` or `chat`) for what the main button and the cards open.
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
