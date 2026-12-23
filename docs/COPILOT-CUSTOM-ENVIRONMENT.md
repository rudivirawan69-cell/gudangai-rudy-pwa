# GudangAI-69 — GitHub Copilot Custom Environment (Codespaces)

## Purpose

Run GitHub Copilot Agent sessions in a repository-owned GitHub Codespace using the
Copilot host feature. This environment is intended for repository work, local
validation, and commits to a dedicated feature branch.

## Configuration

The environment is defined in `.devcontainer/devcontainer.json`:

- Ubuntu Dev Container base image.
- Node.js 22, matching the repository CI workflow.
- GitHub Copilot host (`copilotd`) feature.
- `npm ci --no-audit --no-fund` after container creation.

The lockfile is authoritative. Do not replace `npm ci` with an unlocked install.

## Create the Codespace

Create a Codespace from the branch containing this configuration:

```bash
gh auth refresh -s codespace
gh codespace create \
  -r rudivirawan69-cell/gudangai-rudy-pwa \
  -b setup/copilot-codespaces-agent-env
```

Alternatively, use the GitHub repository's **Code → Codespaces** interface and
select the same branch.

Wait for the dev container to finish building and for the Copilot host feature
to register the environment. In a supported Copilot client, sign in with the
same GitHub account and select the registered Codespaces environment before
starting an agent session.

To inspect host startup logs:

```bash
tail -F /workspaces/.copilotd/logs/copilotd.log
```

## Initial verification

Run these commands inside the Codespace:

```bash
node --version
npm --version
git status --short --branch
npm run lint
npm test
npm run build
```

Run the full checks as resources permit. Report each command as PASS, FAIL, or
NOT RUN. Do not claim success for checks that were not executed.

## Agent permissions and branch policy

- Work only on a dedicated feature/audit branch.
- Commit only to that branch.
- Do not push changes to `main`.
- Do not merge pull requests.
- Do not deploy Cloudflare Workers or Google Apps Script.
- Do not run remote D1 migrations.
- Do not write to production Google Sheets, Supabase, or Cloudflare resources.
- Do not add production credentials or secrets to the Codespace, repository,
  devcontainer configuration, logs, or commits.
- Do not run transaction tests against production data.
- Preserve Gudang Depan/Gudang Belakang isolation and all documented business
  rules in `AGENTS.md`.

## Secrets and Cloudflare safety

No production secrets are required to build and test the frontend locally.
Do not configure `CLOUDFLARE_API_TOKEN`, Apps Script credentials, Supabase
service-role keys, or production write tokens in this Codespace.

The repository's `wrangler.jsonc` contains production resource identifiers
and bindings. A local build does not authorize a deploy. Avoid Wrangler commands
that deploy, migrate, or mutate remote resources.

## Pull request and deployment gate

A pull request may be opened after the diff and test evidence have been reviewed.
Merge and deployment require separate, explicit operator approval. The
production workflow must remain unchanged by this environment setup.
