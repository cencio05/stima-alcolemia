export interface HourMinute {
  h: number;
  m: number;
}

export interface Session {
  startMs: number;
  endMs: number;
}

export function parseHHMM(text: string): HourMinute | null {
  const match = /^(\d{1,2}):(\d{2})$/.exec(text.trim());
  if (!match) return null;
  const h = Number(match[1]);
  const m = Number(match[2]);
  if (h > 23 || m > 59) return null;
  return { h, m };
}

export function formatHHMM(ms: number): string {
  const d = new Date(ms);
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

/** Ultima occorrenza dell'orario hh:mm (ora locale) non successiva a `referenceMs`. */
function latestOccurrenceAtOrBefore(hm: HourMinute, referenceMs: number): number {
  const d = new Date(referenceMs);
  d.setHours(hm.h, hm.m, 0, 0);
  if (d.getTime() > referenceMs) d.setDate(d.getDate() - 1);
  return d.getTime();
}

/**
 * Interpreta gli orari di inizio e fine come appartenenti alle ultime 24 ore:
 * la fine è l'ultima occorrenza non successiva ad adesso, l'inizio l'ultima
 * occorrenza non successiva alla fine (così 22:30 → 01:15 attraversa la mezzanotte).
 */
export function resolveSession(start: string, end: string, nowMs: number): Session | null {
  const s = parseHHMM(start);
  const e = parseHHMM(end);
  if (!s || !e) return null;
  const endMs = latestOccurrenceAtOrBefore(e, nowMs);
  const startMs = latestOccurrenceAtOrBefore(s, endMs);
  return { startMs, endMs };
}

/** Valori iniziali: fine = adesso arrotondato per difetto ai 5 minuti, inizio = 2 ore prima. */
export function defaultTimes(nowMs: number): { start: string; end: string } {
  const end = new Date(nowMs);
  end.setSeconds(0, 0);
  end.setMinutes(end.getMinutes() - (end.getMinutes() % 5));
  const start = new Date(end.getTime() - 2 * 60 * 60 * 1000);
  return { start: formatHHMM(start.getTime()), end: formatHHMM(end.getTime()) };
}

/** Giorno di calendario (locale) di `ms` rispetto a quello di `referenceMs`: -1 ieri, 0 oggi, 1 domani… */
export function dayOffset(ms: number, referenceMs: number): number {
  const a = new Date(ms);
  const b = new Date(referenceMs);
  const da = Date.UTC(a.getFullYear(), a.getMonth(), a.getDate());
  const db = Date.UTC(b.getFullYear(), b.getMonth(), b.getDate());
  return Math.round((da - db) / 86_400_000);
}

/** "alle 23:40", "domani alle 02:40", "ieri alle 22:10". */
export function formatRelativeTime(ms: number, nowMs: number): string {
  const offset = dayOffset(ms, nowMs);
  const hhmm = formatHHMM(ms);
  if (offset === 0) return `alle ${hhmm}`;
  if (offset === 1) return `domani alle ${hhmm}`;
  if (offset === -1) return `ieri alle ${hhmm}`;
  return `alle ${hhmm}`;
}

export function formatDuration(ms: number): string {
  const totalMin = Math.round(ms / 60_000);
  const h = Math.floor(totalMin / 60);
  const m = totalMin % 60;
  if (h === 0) return `${m} min`;
  if (m === 0) return `${h} h`;
  return `${h} h ${m} min`;
}
