/**
 * Pure formatting for the staff app's attendance views (no React Native imports, unit tested).
 * Times are shown in the phone's local time zone, which is the branch's time zone for on-site staff.
 */
import type { AttendanceSession, AttendanceToday, MyAttendance } from './apiClient';

export type Tone = 'ok' | 'warn' | 'err' | 'neutral';

export interface Chip {
  label: string;
  tone: Tone;
}

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

function parse(iso: string | null | undefined): Date | null {
  if (!iso) return null;
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? null : d;
}

/** "9:02 am", "12:30 pm" */
export function formatClock(iso: string | null | undefined): string {
  const d = parse(iso);
  if (!d) return '';
  const h = d.getHours();
  const m = d.getMinutes();
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${h12}:${String(m).padStart(2, '0')} ${h < 12 ? 'am' : 'pm'}`;
}

/** 465 -> "7h 45m", 480 -> "8h", 45 -> "45m", null -> "—" */
export function formatDuration(minutes: number | null | undefined): string {
  if (minutes === null || minutes === undefined || !Number.isFinite(minutes) || minutes < 0) return '—';
  const total = Math.round(minutes);
  const h = Math.floor(total / 60);
  const m = total % 60;
  if (h === 0) return `${m}m`;
  return m === 0 ? `${h}h` : `${h}h ${m}m`;
}

export function localDateKey(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/** "Today", "Yesterday" or "Tue 9 Dec" */
export function formatDayLabel(iso: string | null | undefined, now: Date = new Date()): string {
  const d = parse(iso);
  if (!d) return '';
  const key = localDateKey(d);
  if (key === localDateKey(now)) return 'Today';
  const yesterday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1);
  if (key === localDateKey(yesterday)) return 'Yesterday';
  return `${WEEKDAYS[d.getDay()]} ${d.getDate()} ${MONTHS[d.getMonth()]}`;
}

/** Status pill on the Badge tab. */
export function todayPill(today: AttendanceToday | null | undefined): { label: string; tone: Tone } {
  if (!today) return { label: 'Today: not loaded', tone: 'neutral' };
  const where = today.locationName ? ` · ${today.locationName}` : '';
  const at = formatClock(today.since);
  switch (today.status) {
    case 'IN':
      return { label: `In since ${at || '—'}${where}`, tone: 'ok' };
    case 'OUT':
      return { label: at ? `Out at ${at}${where}` : `Checked out${where}`, tone: 'neutral' };
    default:
      return { label: 'Not checked in today', tone: 'warn' };
  }
}

/** Banner text when today's status changes after a kiosk tap or door scan; null when nothing changed. */
export function statusChangeMessage(
  previous: AttendanceToday | null | undefined,
  next: AttendanceToday | null | undefined
): string | null {
  if (!previous || !next) return null;
  if (previous.status === next.status && previous.since === next.since) return null;
  const where = next.locationName ? ` · ${next.locationName}` : '';
  const at = formatClock(next.since);
  if (next.status === 'IN') return `Checked in${at ? ` at ${at}` : ''}${where}`;
  if (next.status === 'OUT') return `Checked out${at ? ` at ${at}` : ''}${where}`;
  return null;
}

export function sessionChips(session: AttendanceSession): Chip[] {
  const chips: Chip[] = [];
  if (!session.checkOutAt && session.status === 'OPEN') chips.push({ label: 'In progress', tone: 'ok' });
  if (session.lateMinutes && session.lateMinutes > 0) {
    chips.push({ label: `Late ${formatDuration(session.lateMinutes)}`, tone: 'warn' });
  }
  if (session.earlyLeaveMinutes && session.earlyLeaveMinutes > 0) {
    chips.push({ label: `Left early ${formatDuration(session.earlyLeaveMinutes)}`, tone: 'warn' });
  }
  if (session.status === 'AUTO_CLOSED') chips.push({ label: 'No check-out', tone: 'err' });
  if (session.needsReview) chips.push({ label: 'Needs review', tone: 'err' });
  return chips;
}

export interface SessionRow {
  id: string;
  dayLabel: string;
  locationName: string;
  inLabel: string;
  outLabel: string;
  workedLabel: string;
  chips: Chip[];
}

export function toSessionRow(session: AttendanceSession, now: Date = new Date()): SessionRow {
  const open = !session.checkOutAt;
  return {
    id: session.id,
    dayLabel: formatDayLabel(session.checkInAt, now),
    locationName: session.locationName,
    inLabel: formatClock(session.checkInAt) || '—',
    outLabel: open ? '—' : formatClock(session.checkOutAt) || '—',
    workedLabel: session.status === 'AUTO_CLOSED' && session.workedMinutes === null ? '—' : formatDuration(session.workedMinutes),
    chips: sessionChips(session)
  };
}

/** Newest first. */
export function sortSessions(sessions: AttendanceSession[]): AttendanceSession[] {
  return [...sessions].sort((a, b) => (parse(b.checkInAt)?.getTime() ?? 0) - (parse(a.checkInAt)?.getTime() ?? 0));
}

export function totalsLabel(totals: MyAttendance['totals'] | null | undefined): string {
  if (!totals) return '';
  const days = totals.days === 1 ? '1 day' : `${totals.days} days`;
  return `${formatDuration(totals.workedMinutes)} over ${days}`;
}
