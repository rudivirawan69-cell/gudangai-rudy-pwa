# AUDIT MANIFEST — Code.gs 6.9.1 Candidate FullSync

## Target
- Repository: rudivirawan69-cell/gudangai-rudy-pwa
- Branch: audit/code-gs-6.9.1-candidate-fullsync
- Path: audit/backend/Code.gs-6.9.1-CANDIDATE-FULLSYNC.gs.txt

## Integrity (source, verified 2026-12-23)
- Bytes: 326234
- Lines (newline count): 7173
- SHA-256: e0db9221cf4626f5eb2813c4bc67534eb695691766e59479207c30fe1fcde501
- BACKEND_VERSION: 6.6.6+HOLD-SIMPLE+AGENT-KNOWLEDGE
- BACKEND_BUILD: 6.9.1+FULLSYNC-HOLD-NOTIF

## Status
Full binary-identical file upload via MCP Contents API is blocked by tool payload size
(~326 KB plain text exceeds single-call argument capacity in this agent channel).

## Parts for offline assembly (optional)
Parts under audit/backend/parts/ can be concatenated in order to reconstruct the exact source:
  cat part_00.txt part_01.txt ... part_08.txt > Code.gs-6.9.1-CANDIDATE-FULLSYNC.gs.txt
  sha256sum Code.gs-6.9.1-CANDIDATE-FULLSYNC.gs.txt
  # must equal e0db9221cf4626f5eb2813c4bc67534eb695691766e59479207c30fe1fcde501

## Policy
- Do NOT merge this PR as a deployment.
- Do NOT replace production Code.gs from this branch without explicit promotion.
- main / Cloudflare Worker / Apps Script production were not modified by this audit upload.
