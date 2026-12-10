/** Pure door-QR logic for the staff app (no React Native imports, unit tested). */
import { ApiClientError, blockingErrorCode, type StaffScanResult } from './apiClient';
import { formatDuration, type Tone } from './attendanceFormat';

export const DOOR_CODE_PREFIX = 'TAPSTEAD-DOOR1.';

/** Door posters encode `TAPSTEAD-DOOR1.<locationId>.<version>.<sig>`. */
export function looksLikeDoorCode(value: string | null | undefined): boolean {
  if (!value) return false;
  const v = value.trim();
  return v.startsWith(DOOR_CODE_PREFIX) && v.split('.').length === 4 && v.length <= 512;
}

/** Codes the door-scan endpoint uses for a refused scan (shown as a result, never as "sign in again"). */
export const DOOR_REJECT_CODES = [
  'DOOR_CODE_INVALID',
  'DOOR_QR_DISABLED',
  'WRONG_BRANCH',
  'OUTSIDE_GEOFENCE',
  'VALIDATION_ERROR'
] as const;

const REJECT_TITLES: Record<string, string> = {
  DOOR_CODE_INVALID: 'Door code not valid',
  DOOR_QR_DISABLED: 'Door QR is switched off',
  WRONG_BRANCH: 'Not your branch',
  OUTSIDE_GEOFENCE: "You're not at the branch",
  VALIDATION_ERROR: 'Door code not valid'
};

const REJECT_HINTS: Record<string, string> = {
  DOOR_CODE_INVALID: 'This poster may be old. Ask your admin for the current door QR.',
  DOOR_QR_DISABLED: 'Use the kiosk or your badge instead.',
  WRONG_BRANCH: 'You can only check in at your own branch.',
  OUTSIDE_GEOFENCE: 'Move closer to the entrance, make sure location is on, and scan again.'
};

export interface DoorScanView {
  tone: Tone;
  title: string;
  message: string;
  detail: string | null;
}

export function viewForScanResult(res: StaffScanResult): DoorScanView {
  switch (res.result) {
    case 'CHECK_IN': {
      const late = res.lateMinutes && res.lateMinutes > 0 ? `Late by ${formatDuration(res.lateMinutes)}` : null;
      return { tone: 'ok', title: 'Checked in', message: res.message, detail: late };
    }
    case 'CHECK_OUT': {
      const parts: string[] = [];
      if (res.workedMinutes !== null && res.workedMinutes !== undefined) parts.push(`Worked ${formatDuration(res.workedMinutes)}`);
      if (res.earlyLeaveMinutes && res.earlyLeaveMinutes > 0) parts.push(`left ${formatDuration(res.earlyLeaveMinutes)} early`);
      return { tone: 'ok', title: 'Checked out', message: res.message, detail: parts.length ? parts.join(' · ') : null };
    }
    case 'DUPLICATE_IGNORED':
      return { tone: 'warn', title: 'Already recorded', message: res.message, detail: 'Your last scan already counted.' };
    case 'TOO_SOON':
      return {
        tone: 'warn',
        title: 'Too soon to check out',
        message: res.message,
        detail: 'You checked in less than a minute ago.'
      };
    default: {
      const reason = res.reason ?? '';
      return {
        tone: 'err',
        title: REJECT_TITLES[reason] ?? 'Not recorded',
        message: res.message,
        detail: REJECT_HINTS[reason] ?? null
      };
    }
  }
}

/**
 * Turns a failed door-scan request into a result screen. Returns null when the error must be handled by
 * the app instead (session ended, phone not authorised, staff-only app).
 */
export function viewForScanError(err: unknown): DoorScanView | null {
  if (blockingErrorCode(err)) return null;
  if (err instanceof ApiClientError) {
    if ((DOOR_REJECT_CODES as readonly string[]).includes(err.code)) {
      return { tone: 'err', title: REJECT_TITLES[err.code], message: err.message, detail: REJECT_HINTS[err.code] ?? null };
    }
    if (err.status === 401) return null;
    if (err.code === 'NETWORK_ERROR') {
      return { tone: 'err', title: 'No connection', message: err.message, detail: 'Nothing was recorded. Try again.' };
    }
    if (err.status === 403) {
      return { tone: 'err', title: 'Not allowed', message: err.message, detail: null };
    }
    return { tone: 'err', title: 'Not recorded', message: err.message, detail: 'Try again, or use the kiosk.' };
  }
  return {
    tone: 'err',
    title: 'Not recorded',
    message: err instanceof Error ? err.message : 'Something went wrong.',
    detail: 'Try again, or use the kiosk.'
  };
}

export function viewForNonDoorCode(): DoorScanView {
  return {
    tone: 'warn',
    title: 'Not a door code',
    message: 'That QR code is not a Tapstead door code.',
    detail: 'Scan the door QR poster at your branch entrance.'
  };
}
