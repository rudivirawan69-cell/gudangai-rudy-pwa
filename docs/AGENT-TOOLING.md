# GudangAI Agent Tooling

This repository connects two development-time tools:

1. **UI UX Pro Max** — project-local design and UX skill.
2. **Superpowers** — official coding-agent plugin for structured discovery, planning, TDD, debugging, review, and verification.
3. **GitHub MCP** — repository and pull-request tools for Gemini CLI.

Neither tool is a PWA runtime dependency. They do not change production app behavior or grant access to warehouse data.

## UI UX Pro Max

The installed skill is committed at:

`.agents/skills/ui-ux-pro-max/SKILL.md`

Use it for interface audits, visual design, accessibility, responsive behavior, and UI implementation. Setup and refresh:

```bash
npm run uiux:setup
npm run uiux:update
```

The skill uses local searchable design guidance and is loaded by compatible coding agents that support project skills. Keep the skill directory committed so it is available to repository collaborators.

## Superpowers

The repository-scoped Codex marketplace is:

`.agents/plugins/marketplace.json`

It points to the official upstream plugin `obra/superpowers`. The project config enables the plugin after it is installed:

`.codex/config.toml`

### Connect in Codex App

1. Open this repository as a trusted project in Codex.
2. Restart or refresh Codex after pulling the repository changes.
3. Open **Plugins** / **Plugins Directory**.
4. Select the **GudangAI Agent Plugins** repository marketplace.
5. Install **Superpowers** from that marketplace.
6. Start a new coding session. The project config enables `superpowers@gudangai-agent-plugins`.

If the repository marketplace is not listed, use **Add plugin marketplace** and add this repository as the source, then return to the marketplace and install Superpowers. The marketplace source is the GitHub repository `rudivirawan69-cell/gudangai-rudy-pwa`, branch `main`.

### What is and is not automatic

- The repository contains the marketplace catalog and project-level enabled setting.
- Codex still requires a user-initiated plugin installation in the local Codex environment. A Git commit cannot silently install software into a user's device or account.
- Once installed and loaded in a new session, Superpowers provides its own skills and session workflow.
- Superpowers is a development methodology/plugin, not an Anthropic Claude model, Claude API credential, or Claude subscription.

## Gemini CLI + GitHub MCP

The project-level Gemini CLI configuration is `.gemini/settings.json`. It starts the official GitHub MCP server with repository and pull-request toolsets only.

To connect:

1. Install and authenticate Gemini CLI, then open this repository as the working directory.
2. Create a GitHub fine-grained personal access token limited to this repository. Grant only the contents and pull-request permissions needed for your work.
3. Set `GITHUB_PERSONAL_ACCESS_TOKEN` in your local shell or secret manager before starting Gemini CLI. Never put the token in this repository or commit it.
4. Start Gemini CLI and run `/mcp` to confirm that the `github` server and its tools are available.

The token's GitHub permissions determine what Gemini can read or change. The repository config does not contain credentials; it passes the local token to the official MCP server and excludes other GitHub toolsets. The first run may use `npx` to download the server package.

## GudangAI project safeguards

- Preserve Gudang Depan unless a task explicitly authorizes changing it.
- Keep Gudang Depan and Gudang Belakang data, themes, storage keys, and transaction contexts isolated.
- Do not change the app header, auth, API contracts, Worker, Apps Script, spreadsheet IDs, sync queue, or deployment configuration during a UI-only task.
- Use a feature branch and PR. Do not merge or deploy without explicit user authorization.
- Run the relevant tests, lint, build, and responsive/browser checks before claiming completion.
- Never claim a skill/plugin is active in a user's local Codex environment until installation is confirmed there.
