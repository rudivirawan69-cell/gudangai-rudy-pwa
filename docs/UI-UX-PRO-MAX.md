# UI UX Pro Max — GudangAI PWA

This repository uses the official [UI UX Pro Max skill](https://github.com/nextlevelbuilder/ui-ux-pro-max-skill) as a **design-time assistant skill**. It is not a browser dependency and is not bundled into the deployed PWA runtime.

## Install for Codex

From the repository root, with Node.js/npm and Python 3.x available:

```bash
npm run uiux:setup
```

The official CLI installs the skill into the Codex-compatible project skill location. The generated skill directory should be committed if the team wants it available to every repository checkout.

To refresh the installed skill:

```bash
npm run uiux:update
```

Official upstream: https://github.com/nextlevelbuilder/ui-ux-pro-max-skill  
CLI package: https://www.npmjs.com/package/ui-ux-pro-max-cli

## Scope for this PWA

Use UI UX Pro Max for design-system research, component patterns, typography, color, responsive behavior, accessibility, and visual QA. Apply its recommendations to the existing React + Vite + Tailwind CSS 4 codebase.

The PWA's production UI remains governed by the current application architecture. Do not add UI UX Pro Max as a runtime dependency. Do not change warehouse data routing, authentication, Worker endpoints, Apps Script, sync behavior, or deployment settings as part of a design-only task.

## Warehouse separation requirements

- Gudang Depan remains the existing production context and must not be disrupted.
- Gudang Belakang must have its own visual identity and isolated theme persistence.
- Do not implement a functional warehouse switch until the Back API adapter and backend route are present and verified.
- Never mix Front and Back stock totals, transactions, history, or sync queues.


## Superpowers development workflow

The project also catalogs the official `obra/superpowers` plugin for Codex in `.agents/plugins/marketplace.json`. Superpowers is a development-time methodology/plugin, not a PWA runtime dependency.

Install it in Codex App:
1. Open **Plugins** in the Codex sidebar.
2. Find **Superpowers** in the **Coding** category.
3. Select **Install Plugin** and follow the prompts.
4. Start a new coding session so the skills are loaded.

Official upstream: https://github.com/obra/superpowers

The plugin provides structured brainstorming, implementation plans, TDD, debugging, code review, and branch-finishing workflows. It does not provide Anthropic Claude models, API access, or credentials.
