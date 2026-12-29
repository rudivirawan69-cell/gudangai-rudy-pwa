const SENSITIVE_PATTERNS = [
  /(?:api[_-]?key|access[_-]?token|refresh[_-]?token|client[_-]?secret|password|passwd|authorization)\s*[:=]/i,
  /\b(?:Bearer\s+)[A-Za-z0-9._~+\/-]{12,}/i,
  /\b(?:sk-[A-Za-z0-9_-]{16,}|gh[pousr]_[A-Za-z0-9]{20,})\b/i,
  /\b\d{10,}\b/,
];
const OPERATIONAL_PATTERNS = [
  /\b(?:stock|stok|saldo|qty|quantity|persediaan)\b.{0,50}\b\d+(?:[.,]\d+)?\b/i,
  /\b(?:po|purchase order|barang masuk|barang keluar|rusak|transaksi)\b/i,
  /\b(?:CV|PT)[- ]?\d{3,}\b/i,
  /\b(?:MENUNGGU|SEBAGIAN|SELESAI)\b/,
];

export const RUBEE_MEMORY_CATEGORIES = Object.freeze([
  'user_preference', 'approved_project_decision', 'workflow_preference', 'skill_note',
]);

export function validateRubeeMemoryCandidate(candidate) {
  if (!candidate || typeof candidate !== 'object' || Array.isArray(candidate)) {
    return { ok: false, code: 'MEMORY_CANDIDATE_INVALID' };
  }
  const category = String(candidate.category || '');
  const content = String(candidate.content || '').trim();
  if (!RUBEE_MEMORY_CATEGORIES.includes(category)) return { ok: false, code: 'MEMORY_CATEGORY_NOT_ALLOWED' };
  if (!content || content.length > 700) return { ok: false, code: 'MEMORY_CONTENT_INVALID' };
  if (SENSITIVE_PATTERNS.some((pattern) => pattern.test(content))) return { ok: false, code: 'MEMORY_SENSITIVE_DATA_BLOCKED' };
  if (OPERATIONAL_PATTERNS.some((pattern) => pattern.test(content))) return { ok: false, code: 'MEMORY_OPERATIONAL_DATA_BLOCKED' };
  if (candidate.userApproved !== true) return { ok: false, code: 'MEMORY_EXPLICIT_APPROVAL_REQUIRED' };
  return {
    ok: true,
    code: 'MEMORY_CANDIDATE_APPROVED_FOR_REVIEW',
    category,
    content,
    persistence: 'not_implemented_by_policy_module',
  };
}
