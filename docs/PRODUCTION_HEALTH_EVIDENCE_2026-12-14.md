# Production Worker Health Evidence — 2026-12-14

Repository: `rudivirawan69-cell/gudangai-rudy-pwa`
Canonical endpoint: `https://gudangai-rudy-pwa-69.rudivirawan69.workers.dev/api/agent/health`
Verification method: direct HTTP fetch of the public health endpoint, fresh request (cache preference 0).
Result: HTTP content successfully returned JSON with `success:true`.

## Observed response fields

| Field | Observed value |
|---|---|
| `mode` | `hybrid` |
| `primary` | `cloudflare-workers-ai` |
| `primaryConfigured` | `true` |
| `model` | `@cf/meta/llama-3.1-8b-instruct-fast` |
| `nineRouterConfigured` | `false` |
| `anthropicFallbackEnabled` | `true` |
| `anthropicConfigured` | `true` |
| `anthropicModel` | `claude-sonnet-5-5` |
| `authRequired` | `true` |
| `authConfigured` | `true` |
| `dataToolsConfigured` | `true` |
| `dataToolsMode` | `read_only_allowlist` |
| `notionConfigured` | `true` |
| `agentStage` | `read_only_live_data` |
| `deploymentTarget` | canonical Cloudflare Worker URL |

The health response also advertises live intent and read-only action names. Advertising an action is not proof that its Apps Script handler exists or that the action returns valid live data. Cross-layer handler verification remains mandatory.

## Interpretation

1. Workers AI is configured as the primary provider.
2. Anthropic fallback is enabled and reported configured.
3. Supabase authentication is reported configured.
4. Data tools are configured in read-only allowlist mode.
5. Notion configuration is detected as present by the Worker.
6. The response does not identify Gemini AI Studio as a configured provider.
7. Health status does not validate a Notion token, page sharing, user/page allowlist correctness, or a successful authenticated Notion content read.
8. Health status does not prove every advertised live action has a valid Apps Script implementation.

## Remaining acceptance tests

- Send a documentation request through Rubee using an authenticated allowed Supabase user.
- Confirm relevant content is returned from an allowlisted Notion page, with source identity and retrieval timestamp.
- Confirm an unapproved user is denied.
- Confirm a non-allowlisted page is never fetched.
- Verify each advertised action against the current Apps Script dispatcher and handler implementation.
- Keep Gemini out of production provider claims until a separately reviewed adapter and live invocation test exist.

## Safety

This is a read-only health observation. No secrets were retrieved, displayed, or changed. No production configuration, Apps Script, spreadsheet, Supabase, transaction, PO, or deployment state was modified.
