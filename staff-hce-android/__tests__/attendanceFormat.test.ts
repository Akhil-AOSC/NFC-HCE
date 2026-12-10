import { describe, expect, it } from 'vitest';
import type { AttendanceSession } from '../src/services/apiClient';
import {
  formatClock,
  formatDayLabel,
  formatDuration,
  sessionChips,
  sortSessions,
  statusChangeMessage,
  todayPill,
  toSessionRow,
  totalsLabel
} from '../src/services/attendanceFormat';

/** Local-time ISO strings so the tests pass in any time zone. */
const at = (y: number, mo: number, d: number, h: number, mi: number) => new Date(y, mo - 1, d, h, mi).toISOString();

function session(over: Partial<AttendanceSession> = {}): AttendanceSession {
  return {
    id: 's1',
    locationName: 'Sydney Office',
    checkInAt: at(2026, 12, 9, 9, 2),
    checkOutAt: at(2026, 12, 9, 17, 5),
    checkInMethod: 'HCE',
    checkOutMethod: 'HCE',
    status: 'CLOSED',
    workedMinutes: 483,
    lateMinutes: null,
    earlyLeaveMinutes: null,
    needsReview: false,
    ...over
  };
}

describe('attendance formatting', () => {
  it('formats clock times as h:mm am/pm', () => {
    expect(formatClock(at(2026, 12, 9, 9, 2))).toBe('9:02 am');
    expect(formatClock(at(2026, 12, 9, 0, 5))).toBe('12:05 am');
    expect(formatClock(at(2026, 12, 9, 12, 30))).toBe('12:30 pm');
    expect(formatClock(at(2026, 12, 9, 17, 0))).toBe('5:00 pm');
    expect(formatClock(null)).toBe('');
    expect(formatClock('garbage')).toBe('');
  });

  it('formats worked durations', () => {
    expect(formatDuration(465)).toBe('7h 45m');
    expect(formatDuration(480)).toBe('8h');
    expect(formatDuration(45)).toBe('45m');
    expect(formatDuration(0)).toBe('0m');
    expect(formatDuration(null)).toBe('—');
    expect(formatDuration(-3)).toBe('—');
  });

  it('labels days relative to today', () => {
    const now = new Date(2026, 11, 10, 8, 0);
    expect(formatDayLabel(at(2026, 12, 10, 7, 0), now)).toBe('Today');
    expect(formatDayLabel(at(2026, 12, 9, 9, 0), now)).toBe('Yesterday');
    expect(formatDayLabel(at(2026, 12, 2, 9, 0), now)).toBe('Wed 2 Dec');
  });

  it('builds the today status pill', () => {
    expect(todayPill({ status: 'IN', since: at(2026, 12, 9, 9, 2), locationName: 'Sydney Office' })).toEqual({
      label: 'In since 9:02 am · Sydney Office',
      tone: 'ok'
    });
    expect(todayPill({ status: 'OUT', since: at(2026, 12, 9, 17, 5), locationName: null })).toEqual({
      label: 'Out at 5:05 pm',
      tone: 'neutral'
    });
    expect(todayPill({ status: 'NOT_STARTED', since: null, locationName: null }).label).toBe('Not checked in today');
    expect(todayPill(null).tone).toBe('neutral');
  });

  it('announces status changes after a tap, but not on first load', () => {
    const before = { status: 'NOT_STARTED' as const, since: null, locationName: null };
    const inNow = { status: 'IN' as const, since: at(2026, 12, 9, 9, 2), locationName: 'Sydney Office' };
    expect(statusChangeMessage(null, inNow)).toBeNull();
    expect(statusChangeMessage(before, inNow)).toBe('Checked in at 9:02 am · Sydney Office');
    expect(statusChangeMessage(inNow, inNow)).toBeNull();
    const out = { status: 'OUT' as const, since: at(2026, 12, 9, 17, 5), locationName: 'Sydney Office' };
    expect(statusChangeMessage(inNow, out)).toBe('Checked out at 5:05 pm · Sydney Office');
    // a second visit the same day changes "since" while staying IN
    const again = { ...inNow, since: at(2026, 12, 9, 18, 0) };
    expect(statusChangeMessage(out, again)).toBe('Checked in at 6:00 pm · Sydney Office');
    expect(statusChangeMessage(inNow, before)).toBeNull();
  });

  it('shows late / early / review chips', () => {
    expect(sessionChips(session())).toEqual([]);
    const chips = sessionChips(session({ lateMinutes: 12, earlyLeaveMinutes: 75, needsReview: true }));
    expect(chips.map((c) => c.label)).toEqual(['Late 12m', 'Left early 1h 15m', 'Needs review']);
    expect(sessionChips(session({ status: 'OPEN', checkOutAt: null }))[0]).toEqual({ label: 'In progress', tone: 'ok' });
    expect(sessionChips(session({ status: 'AUTO_CLOSED', needsReview: true, workedMinutes: null })).map((c) => c.label)).toEqual([
      'No check-out',
      'Needs review'
    ]);
  });

  it('maps a session to a list row and sorts newest first', () => {
    const now = new Date(2026, 11, 10, 8, 0);
    expect(toSessionRow(session(), now)).toMatchObject({
      dayLabel: 'Yesterday',
      locationName: 'Sydney Office',
      inLabel: '9:02 am',
      outLabel: '5:05 pm',
      workedLabel: '8h 3m'
    });
    expect(toSessionRow(session({ status: 'OPEN', checkOutAt: null, workedMinutes: null }), now).outLabel).toBe('—');
    const older = session({ id: 'old', checkInAt: at(2026, 12, 1, 9, 0) });
    expect(sortSessions([older, session()]).map((s) => s.id)).toEqual(['s1', 'old']);
  });

  it('summarises totals', () => {
    expect(totalsLabel({ workedMinutes: 2400, days: 5 })).toBe('40h over 5 days');
    expect(totalsLabel({ workedMinutes: 30, days: 1 })).toBe('30m over 1 day');
  });
});
