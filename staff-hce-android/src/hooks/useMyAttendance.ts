import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, type AppStateStatus } from 'react-native';
import { ApiClientError, fetchMyAttendance, type MyAttendance } from '../services/apiClient';
import { statusChangeMessage } from '../services/attendanceFormat';

export const ATTENDANCE_POLL_MS = 15_000;
const BANNER_MS = 6_000;

interface Options {
  apiBaseUrl: string;
  jwtToken: string;
  /** Session ended / phone not authorised: the app decides what to show. Returns true when handled. */
  onAuthError: (err: unknown) => boolean;
}

/**
 * Loads /api/me/attendance and polls it every 15 s while the app is in the foreground, so a kiosk tap
 * shows up on the phone within seconds ("Checked in at 9:02 am · Sydney Office" banner).
 */
export function useMyAttendance({ apiBaseUrl, jwtToken, onAuthError }: Options) {
  const [data, setData] = useState<MyAttendance | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [banner, setBanner] = useState<string | null>(null);
  const lastToday = useRef<MyAttendance['today'] | null>(null);
  const inFlight = useRef(false);
  const bannerTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const onAuthErrorRef = useRef(onAuthError);
  onAuthErrorRef.current = onAuthError;

  const showBanner = useCallback((message: string) => {
    setBanner(message);
    if (bannerTimer.current) clearTimeout(bannerTimer.current);
    bannerTimer.current = setTimeout(() => setBanner(null), BANNER_MS);
  }, []);

  const refresh = useCallback(
    async (opts: { silent?: boolean; showSpinner?: boolean } = {}) => {
      if (inFlight.current) return;
      inFlight.current = true;
      if (opts.showSpinner) setLoading(true);
      try {
        const next = await fetchMyAttendance(apiBaseUrl, jwtToken);
        const message = statusChangeMessage(lastToday.current, next.today);
        lastToday.current = next.today;
        setData(next);
        setError(null);
        if (message && !opts.silent) showBanner(message);
      } catch (err) {
        if (onAuthErrorRef.current(err)) return;
        if (err instanceof ApiClientError && err.status === 404) {
          setError('Attendance history is not available on this server yet.');
        } else {
          setError(err instanceof Error ? err.message : 'Could not load attendance.');
        }
      } finally {
        inFlight.current = false;
        if (opts.showSpinner) setLoading(false);
      }
    },
    [apiBaseUrl, jwtToken, showBanner]
  );

  useEffect(() => {
    let timer: ReturnType<typeof setInterval> | null = null;
    const start = () => {
      if (timer) return;
      void refresh();
      timer = setInterval(() => void refresh(), ATTENDANCE_POLL_MS);
    };
    const stop = () => {
      if (timer) clearInterval(timer);
      timer = null;
    };
    if (AppState.currentState === 'active' || AppState.currentState == null) start();
    const sub = AppState.addEventListener('change', (state: AppStateStatus) => {
      if (state === 'active') start();
      else stop();
    });
    return () => {
      stop();
      sub.remove();
    };
  }, [refresh]);

  useEffect(
    () => () => {
      if (bannerTimer.current) clearTimeout(bannerTimer.current);
    },
    []
  );

  return { data, loading, error, banner, dismissBanner: () => setBanner(null), refresh };
}
