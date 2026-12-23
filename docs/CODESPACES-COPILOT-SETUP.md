# GudangAI-69 — GitHub Codespaces + Copilot operating guide

## Purpose and isolation model

Use GitHub Codespaces as the online development workstation and GitHub Copilot as a coding assistant. All implementation work starts on a dedicated branch and is delivered through a pull request. The Codespace is not a production runtime and must not be connected to live warehouse mutation credentials.

Repository: `rudivirawan69-cell/gudangai-rudy-pwa`

Default branch: `main`

Dev container: `.devcontainer/devcontainer.json`

Copilot repository instructions: `.github/copilot-instructions.md`

Project-wide agent rules: `AGENTS.md`

## Create a Codespace

1. Open the repository on GitHub.
2. Select the approved development branch in the branch selector.
3. Select **Code → Codespaces → Create codespace**. If prompted, choose the repository's `.devcontainer/devcontainer.json` configuration.
4. Wait for the container setup and `npm ci` to finish.
5. Confirm the VS Code terminal opens in the repository root and run:

```bash
git status --short --branch
node --version
npm --version
```

The development image uses Node.js 22 to match the repository's CI workflow. The container forwards Vite port 5173 and the optional local Worker port 8787. No local Worker is started automatically.

## Copilot setup and permissions

1. Sign in to GitHub Copilot in the Codespace.
2. Confirm repository custom instructions are loaded from `.github/copilot-instructions.md`.
3. For Copilot coding agent tasks, ask it to work from a feature branch and deliver a pull request. Do not grant or configure production deployment credentials.
4. Keep agent write access limited to the task branch and repository changes needed for that task. Review GitHub's current Copilot coding agent and repository access settings in the UI; repository instruction files guide behavior but do not technically enforce account permissions.
5. Require human review before merge. Do not enable auto-merge for this workflow.

## Safe first-run checks

```bash
git status --short --branch
npm ci --no-audit --no-fund
npm run lint
```

Run only the tests relevant to the change. Useful project scripts include:

```bash
npm test
npm run test:agent
npm run test:e2e
npm run build
```

Playwright browser dependencies may need to be installed before `npm run test:e2e`. The full test suite and production build can take time; run them before requesting review when the change scope requires them.

To start the frontend manually:

```bash
npm run dev -- --host 0.0.0.0
```

Use only mock data and isolated test fixtures. Do not add production values to `.env` or `.dev.vars`.

## Production safety rules

- Never run `wrangler deploy` or any production deployment workflow from a Codespace.
- Never run remote D1 migrations, Cloudflare binding/secret writes, Apps Script deployments, `clasp push`, or live Supabase mutations.
- Never copy production secrets, tokens, spreadsheet data, or warehouse transaction records into Codespaces, prompts, logs, or commits.
- Do not edit `wrangler.jsonc`, deployment workflows, Worker bindings, Apps Script, spreadsheet IDs, or live transaction pathways for an unrelated task.
- The `webpack.yml` workflow has a production deployment job gated to manual dispatch with `deploy=true` on `main`; do not dispatch it from this development workflow.
- Pull-request CI may run verification. A successful CI run is not approval to merge or deploy.

## Pull request checklist

- [ ] Work is on a feature branch, not `main`.
- [ ] Scope is limited and the diff has been reviewed.
- [ ] No credentials, environment files, or live data were added.
- [ ] Relevant lint, tests, and build were run and results are recorded.
- [ ] Gudang Depan/Gudang Belakang isolation and transaction contracts remain intact.
- [ ] PR targets `main` and explains behavior, risks, and test evidence.
- [ ] No merge, deployment, migration, or production mutation was performed.

## Important limitations

A committed dev container and Copilot instruction file prepare the repository. They do not create a Codespace, sign in to Copilot, change account billing, create secrets, or enforce GitHub account-level agent permissions. A repository administrator must complete those account/UI steps. Branch protection is also a repository setting and must be configured separately; do not treat agent instructions as a substitute for GitHub enforcement.
