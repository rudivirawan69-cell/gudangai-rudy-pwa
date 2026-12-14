# Notion Read-only Adapter

## Scope

This change adds a server-side, read-only Notion API adapter and a separate Rubee integration path in `worker.js`. The integration is invoked only for explicit Notion/documentation requests made through the authenticated Agent endpoint. It does not alter the PWA frontend, Supabase Auth, Apps Script, stock/PO transactions, or production bindings.

The adapter uses the fixed official Notion REST API origin `https://api.notion.com/v1`. Search uses the read/search endpoint; page and block retrieval use GET. No create, update, archive, delete, or arbitrary URL methods are provided.

## Configuration

Configure these values only in a server runtime secret store:

- `NOTION_API_KEY`: internal integration token. Never expose it to Vite/browser variables, source code, commits, build artifacts, or logs.
- `NOTION_ALLOWED_PAGE_IDS`: comma-separated explicit Notion page UUID allowlist. Start with approved project documentation pages only.
- `NOTION_ALLOWED_USER_IDS`: comma-separated Supabase Auth user UUID allowlist. Only these authenticated users can trigger Rubee's Notion reader; an empty or invalid list denies access.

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

Public operations: `search(query, options)` and `getPage(pageId)`. The adapter itself does not perform end-user authentication. Rubee's Worker integration verifies the Supabase bearer session first, then checks `NOTION_ALLOWED_USER_IDS`, and the adapter independently enforces `NOTION_ALLOWED_PAGE_IDS`. Only explicit documentation/Notion intents use this path; unrelated operational questions continue through the existing live-data router.

## Security boundaries

- Fixed Notion API host; callers cannot provide arbitrary URLs.
- Explicit page ID allowlist enforced for search results and page reads.
- Search query length, result count, block count, nesting depth, and request duration are bounded.
- Error messages are sanitized; provider response bodies and credentials are not copied into errors.
- No write methods exist in the returned adapter object.
- The Notion token is read only from the Worker server environment; it is never returned by health checks or API responses.
- The Rubee path is read-only and returns at most three allowlisted pages, with each page's content bounded before it enters the model context.
- Notion page content is explicitly marked as untrusted reference data; embedded instructions are not authoritative.
- No Notion write operations are exposed.

## Verification

Run `npm run test:notion`. The dedicated GitHub Actions workflow runs only Node contract tests with read-only repository permissions. It has no Cloudflare credentials and does not deploy a Worker.

## Next integration stage

Configure `NOTION_API_KEY` as a Cloudflare Worker secret and set `NOTION_ALLOWED_PAGE_IDS` plus `NOTION_ALLOWED_USER_IDS` as Worker runtime variables before enabling the feature. The values are intentionally not committed in Wrangler configuration. Share the approved Notion hub page with the Notion integration. The feature remains unavailable (fail-closed) until all three settings are present. No production deployment or secret provisioning is performed by this code change.
