# Notion Read-only Adapter

## Scope

This change adds a server-side, read-only Notion API adapter. It is not wired into `worker.js`, the PWA frontend, Rubee's live action router, Supabase, Apps Script, or production bindings.

The adapter uses the fixed official Notion REST API origin `https://api.notion.com/v1`. Search uses the read/search endpoint; page and block retrieval use GET. No create, update, archive, delete, or arbitrary URL methods are provided.

## Configuration

Configure these values only in a server runtime secret store:

- `NOTION_API_KEY`: internal integration token. Never expose it to Vite/browser variables, source code, commits, build artifacts, or logs.
- `NOTION_ALLOWED_PAGE_IDS`: comma-separated explicit Notion page UUID allowlist. Start with approved project documentation pages only.

Initial project documentation hub page ID:

`436a70e4-2674-81f6-8fd6-d0f0ae67a7f8`

Add this ID to the allowlist only after sharing that page with the Notion integration. Child pages must be explicitly added to the allowlist; search results outside the allowlist are discarded.

## Contract

```js
const adapter = createNotionReadOnlyAdapter({
  token: env.NOTION_API_KEY,
  allowedPageIds: parseAllowedNotionPageIds(env.NOTION_ALLOWED_PAGE_IDS),
});
const results = await adapter.search('Rubee architecture');
const page = await adapter.getPage(allowedPageId);
```

Public operations: `search(query, options)` and `getPage(pageId)`. The adapter does not perform end-user authentication; a future Worker route must authenticate the user before calling it and independently enforce page scope.

## Security boundaries

- Fixed Notion API host; callers cannot provide arbitrary URLs.
- Explicit page ID allowlist enforced for search results and page reads.
- Search query length, result count, block count, nesting depth, and request duration are bounded.
- Error messages are sanitized; provider response bodies and credentials are not copied into errors.
- No write methods exist in the returned adapter object.
- This module is not imported by the frontend or production Worker in this PR.

## Verification

Run `npm run test:notion`. The dedicated GitHub Actions workflow runs only Node contract tests with read-only repository permissions. It has no Cloudflare credentials and does not deploy a Worker.

## Next integration stage

A separate PR must add authenticated server routing, user authorization, rate limits, observability without secrets, and Rubee/UI wiring. That PR requires a separate security review and explicit production approval. This adapter PR intentionally does none of those things.
