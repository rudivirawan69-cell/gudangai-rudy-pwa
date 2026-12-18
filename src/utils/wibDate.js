const WIB_TIME_ZONE = 'Asia/Jakarta';

export function todayWibKey(now = new Date()) {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: WIB_TIME_ZONE, year: 'numeric', month: '2-digit', day: '2-digit',
  }).format(now);
}

export function shiftDateKey(dateKey, dayOffset) {
  const match = String(dateKey || '').match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) return '';
  const date = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])));
  if (!Number.isFinite(date.getTime()) || date.toISOString().slice(0, 10) !== dateKey) return '';
  date.setUTCDate(date.getUTCDate() + Number(dayOffset || 0));
  return date.toISOString().slice(0, 10);
}

export function dateKeyInWib(value) {
  if (value === undefined || value === null || value === '') return '';
  const raw = String(value).trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) return shiftDateKey(raw, 0);
  const dmy = raw.match(/^(\d{1,2})[\/.-](\d{1,2})[\/.-](\d{4})$/);
  if (dmy) return shiftDateKey(`${dmy[3]}-${dmy[2].padStart(2, '0')}-${dmy[1].padStart(2, '0')}`, 0);
  const parsed = new Date(value);
  return Number.isFinite(parsed.getTime()) ? todayWibKey(parsed) : '';
}

export function weekdayWibShort(dateKey) {
  const validKey = shiftDateKey(dateKey, 0);
  if (!validKey) return '';
  return new Intl.DateTimeFormat('id-ID', { timeZone: WIB_TIME_ZONE, weekday: 'short' })
    .format(new Date(`${validKey}T00:00:00+07:00`)).replace(/\./g, '');
}
