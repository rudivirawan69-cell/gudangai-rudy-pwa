import { supabaseRestRequest } from './supabaseAuth';

const MAX_TITLE = 120;
const VALID_STATUSES = new Set(['pending', 'completed']);

export async function listAgentReminders(accessToken, { includeCompleted = false } = {}) {
  const query = new URLSearchParams({
    select: 'id,title,due_at,status,created_at,completed_at',
    order: 'due_at.asc',
    ...(includeCompleted ? {} : { status: 'eq.pending' }),
    limit: '50',
  });
  const result = await supabaseRestRequest(`agent_reminders?${query}`, { accessToken });
  return Array.isArray(result) ? result : [];
}

export async function createAgentReminder({ accessToken, userId, title, dueAt }) {
  const cleanTitle = String(title || '').trim();
  const dueDate = new Date(dueAt);
  if (!accessToken || !userId) throw new Error('Login Supabase diperlukan untuk menyimpan reminder.');
  if (cleanTitle.length < 1 || cleanTitle.length > MAX_TITLE) throw new Error('Judul reminder harus berisi 1–120 karakter.');
  if (!Number.isFinite(dueDate.getTime())) throw new Error('Waktu reminder tidak valid.');
  if (dueDate.getTime() <= Date.now()) throw new Error('Waktu reminder harus berada di masa depan.');
  const result = await supabaseRestRequest('agent_reminders?select=id,title,due_at,status,created_at,completed_at', {
    accessToken,
    method: 'POST',
    body: { user_id: userId, title: cleanTitle, due_at: dueDate.toISOString() },
    prefer: 'return=representation',
  });
  return Array.isArray(result) ? result[0] : result;
}

export async function updateAgentReminder({ accessToken, id, status }) {
  if (!accessToken) throw new Error('Login Supabase diperlukan untuk memperbarui reminder.');
  if (!/^[0-9a-f-]{36}$/i.test(String(id || ''))) throw new Error('ID reminder tidak valid.');
  if (!VALID_STATUSES.has(status)) throw new Error('Status reminder tidak valid.');
  const query = new URLSearchParams({ id: `eq.${id}` });
  return supabaseRestRequest(`agent_reminders?${query}`, {
    accessToken,
    method: 'PATCH',
    body: { status, completed_at: status === 'completed' ? new Date().toISOString() : null },
  });
}

export async function deleteAgentReminder({ accessToken, id }) {
  if (!accessToken) throw new Error('Login Supabase diperlukan untuk menghapus reminder.');
  if (!/^[0-9a-f-]{36}$/i.test(String(id || ''))) throw new Error('ID reminder tidak valid.');
  return supabaseRestRequest(`agent_reminders?${new URLSearchParams({ id: `eq.${id}` })}`, { accessToken, method: 'DELETE' });
}

const WIB_OFFSET_MS = 7 * 60 * 60 * 1000;
export function parseNaturalReminder(text, now = new Date()) {
  const value = String(text || '').trim();
  const match = value.match(/^\s*(?:rubee[, ]+)?ingatkan\s+(besok|lusa|hari ini)\s+(pagi|siang|sore|malam)?\s*(?:untuk\s+|agar\s+)?(.+?)\s*$/i);
  if (!match) return null;
  const [, dayWord, timeWord = 'pagi', title] = match;
  if (!title || title.length > MAX_TITLE) return null;
  const nowWib = new Date(now.getTime() + WIB_OFFSET_MS);
  const dayOffset = dayWord.toLowerCase() === 'lusa' ? 2 : dayWord.toLowerCase() === 'hari ini' ? 0 : 1;
  const target = new Date(Date.UTC(nowWib.getUTCFullYear(), nowWib.getUTCMonth(), nowWib.getUTCDate() + dayOffset));
  const hour = ({ pagi: 9, siang: 13, sore: 16, malam: 19 })[String(timeWord || 'pagi').toLowerCase()] || 9;
  target.setUTCHours(hour - 7, 0, 0, 0);
  const dueAt = target;
  if (dueAt.getTime() <= now.getTime()) return null;
  return { title: title.slice(0, MAX_TITLE), dueAt: dueAt.toISOString() };
}
