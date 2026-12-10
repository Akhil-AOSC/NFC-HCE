import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  AppState,
  Linking,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View
} from 'react-native';
import { Camera, useCameraDevice, useCameraPermission, useCodeScanner } from 'react-native-vision-camera';
import { submitDoorScan } from '../services/apiClient';
import {
  looksLikeDoorCode,
  viewForNonDoorCode,
  viewForScanError,
  viewForScanResult,
  type DoorScanView
} from '../services/doorScan';
import { getDoorScanLocation, hasLocationPermission, requestLocationPermission } from '../services/location';
import { colors, radii, spacing, toneColors } from '../theme/tokens';

/** The same code is ignored for this long after a result, so the poster isn't re-scanned instantly. */
const SAME_CODE_COOLDOWN_MS = 8_000;

interface DoorScanScreenProps {
  apiBaseUrl: string;
  jwtToken: string;
  /** Session ended / phone not authorised: the app shows the right screen. */
  onAuthError: (err: unknown) => boolean;
  /** A scan was recorded: refresh today's status. */
  onRecorded: () => void;
}

type Phase = 'scanning' | 'submitting';

export function DoorScanScreen({ apiBaseUrl, jwtToken, onAuthError, onRecorded }: DoorScanScreenProps) {
  const { hasPermission, requestPermission } = useCameraPermission();
  const device = useCameraDevice('back');
  const [askedCamera, setAskedCamera] = useState(false);
  const [locationAllowed, setLocationAllowed] = useState<boolean | null>(null);
  const [appActive, setAppActive] = useState(AppState.currentState === 'active');
  const [phase, setPhase] = useState<Phase>('scanning');
  const [result, setResult] = useState<DoorScanView | null>(null);
  const busy = useRef(false);
  const lastCode = useRef<{ value: string; at: number } | null>(null);

  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => {
      setAppActive(state === 'active');
      if (state === 'active') void hasLocationPermission().then(setLocationAllowed);
    });
    void hasLocationPermission().then(setLocationAllowed);
    return () => sub.remove();
  }, []);

  const askPermissions = useCallback(async () => {
    setAskedCamera(true);
    await requestPermission();
    setLocationAllowed(await requestLocationPermission());
  }, [requestPermission]);

  const handleCode = useCallback(
    async (value: string) => {
      const now = Date.now();
      if (busy.current) return;
      if (lastCode.current && lastCode.current.value === value && now - lastCode.current.at < SAME_CODE_COOLDOWN_MS) return;
      busy.current = true;
      lastCode.current = { value, at: now };

      if (!looksLikeDoorCode(value)) {
        setResult(viewForNonDoorCode());
        return;
      }

      setPhase('submitting');
      try {
        const fix = await getDoorScanLocation();
        const res = await submitDoorScan(apiBaseUrl, jwtToken, {
          doorCode: value.trim(),
          ...(fix
            ? { latitude: fix.latitude, longitude: fix.longitude, ...(fix.accuracyM !== null ? { accuracyM: fix.accuracyM } : {}) }
            : {})
        });
        setResult(viewForScanResult(res));
        if (res.result === 'CHECK_IN' || res.result === 'CHECK_OUT') onRecorded();
      } catch (err) {
        const view = viewForScanError(err);
        if (view) {
          setResult(view);
        } else if (!onAuthError(err)) {
          setResult({ tone: 'err', title: 'Not recorded', message: 'Sign in again and retry.', detail: null });
        }
      } finally {
        setPhase('scanning');
      }
    },
    [apiBaseUrl, jwtToken, onAuthError, onRecorded]
  );

  const codeScanner = useCodeScanner({
    codeTypes: ['qr'],
    onCodeScanned: (codes) => {
      const value = codes[0]?.value;
      if (value) void handleCode(value);
    }
  });

  const dismissResult = useCallback(() => {
    setResult(null);
    if (lastCode.current) lastCode.current = { ...lastCode.current, at: Date.now() };
    busy.current = false;
  }, []);

  // Successful scans close themselves; problems stay until the person reads them.
  useEffect(() => {
    if (!result || result.tone !== 'ok') return;
    const timer = setTimeout(dismissResult, 6_000);
    return () => clearTimeout(timer);
  }, [result, dismissResult]);

  if (!hasPermission) {
    return (
      <ScrollView style={styles.scroll} contentContainerStyle={styles.center}>
        <View style={styles.card}>
          <Text style={styles.title}>Scan the door QR</Text>
          <Text style={styles.body}>
            At your branch entrance, scan the Tapstead door poster to check in or out without the kiosk.
          </Text>
          <Text style={styles.body}>
            <Text style={styles.strong}>Camera</Text> is used only to read the door code.{' '}
            <Text style={styles.strong}>Location</Text> is read once, when you scan, to confirm you are at the branch.
            The app never tracks you.
          </Text>
          <Pressable accessibilityRole="button" style={styles.primaryButton} onPress={() => void askPermissions()}>
            <Text style={styles.primaryButtonText}>Allow camera and location</Text>
          </Pressable>
          {askedCamera ? (
            <>
              <Text style={[styles.body, styles.warnText]}>
                Camera access is off. Turn it on in Settings to scan door codes.
              </Text>
              <Pressable accessibilityRole="button" style={styles.secondaryButton} onPress={() => void Linking.openSettings()}>
                <Text style={styles.secondaryButtonText}>Open Settings</Text>
              </Pressable>
            </>
          ) : null}
        </View>
      </ScrollView>
    );
  }

  const cameraActive = appActive && phase === 'scanning' && !result;

  return (
    <View style={styles.root}>
      <View style={styles.cameraWrap}>
        {device ? (
          <Camera style={StyleSheet.absoluteFill} device={device} isActive={cameraActive} codeScanner={codeScanner} />
        ) : (
          <View style={styles.noCamera}>
            <Text style={styles.noCameraText}>No camera found on this phone.</Text>
          </View>
        )}
        <View pointerEvents="none" style={styles.frame} />
        {phase === 'submitting' ? (
          <View style={styles.busyOverlay}>
            <ActivityIndicator size="large" color={colors.inkOnAccent} />
            <Text style={styles.busyText}>Checking location and recording…</Text>
          </View>
        ) : null}
      </View>
      <View style={styles.footer}>
        <Text style={styles.footerTitle}>Point the camera at the door QR</Text>
        {locationAllowed === false ? (
          <View style={styles.locationRow}>
            <Text style={[styles.footerText, styles.warnText]}>
              Location is off. Branches with a geofence will refuse the scan.
            </Text>
            <Pressable
              accessibilityRole="button"
              style={styles.smallButton}
              onPress={() =>
                void requestLocationPermission().then((ok) => {
                  setLocationAllowed(ok);
                  if (!ok) void Linking.openSettings();
                })
              }
            >
              <Text style={styles.secondaryButtonText}>Allow location</Text>
            </Pressable>
          </View>
        ) : (
          <Text style={styles.footerText}>Your location is read once, only when a door code is scanned.</Text>
        )}
      </View>

      <Modal visible={result !== null} animationType="fade" onRequestClose={dismissResult}>
        {result ? (
          <View style={[styles.resultRoot, { backgroundColor: toneColors[result.tone].fg }]}>
            <ScrollView contentContainerStyle={styles.resultContent}>
              <Text style={styles.resultIcon}>{result.tone === 'ok' ? '✓' : result.tone === 'warn' ? '!' : '✕'}</Text>
              <Text style={styles.resultTitle}>{result.title}</Text>
              <Text style={styles.resultMessage}>{result.message}</Text>
              {result.detail ? <Text style={styles.resultDetail}>{result.detail}</Text> : null}
              <Pressable accessibilityRole="button" style={styles.resultButton} onPress={dismissResult}>
                <Text style={[styles.resultButtonText, { color: toneColors[result.tone].fg }]}>Done</Text>
              </Pressable>
            </ScrollView>
          </View>
        ) : null}
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: colors.bgCanvas
  },
  scroll: {
    flex: 1,
    backgroundColor: colors.bgCanvas
  },
  center: {
    flexGrow: 1,
    justifyContent: 'center',
    padding: spacing.lg,
    width: '100%',
    maxWidth: 520,
    alignSelf: 'center'
  },
  card: {
    backgroundColor: colors.surfaceClay,
    borderRadius: radii.card,
    padding: spacing.xl,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
    gap: spacing.md
  },
  title: {
    fontSize: 22,
    fontWeight: '600',
    color: colors.inkPrimary
  },
  body: {
    fontSize: 14,
    color: colors.inkSecondary,
    lineHeight: 20
  },
  strong: {
    fontWeight: '600',
    color: colors.inkPrimary
  },
  warnText: {
    color: colors.statusWarn
  },
  primaryButton: {
    backgroundColor: colors.accentTerracotta,
    borderRadius: radii.control,
    paddingVertical: spacing.md + 2,
    alignItems: 'center'
  },
  primaryButtonText: {
    color: colors.inkOnAccent,
    fontSize: 15,
    fontWeight: '600'
  },
  secondaryButton: {
    backgroundColor: colors.surfaceClayMuted,
    borderRadius: radii.control,
    paddingVertical: spacing.md,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: colors.borderSubtle
  },
  secondaryButtonText: {
    color: colors.inkPrimary,
    fontSize: 14,
    fontWeight: '500'
  },
  smallButton: {
    backgroundColor: colors.surfaceClayMuted,
    borderRadius: radii.control,
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.md,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
    alignSelf: 'flex-start'
  },
  cameraWrap: {
    flex: 1,
    backgroundColor: '#000',
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center'
  },
  frame: {
    width: '68%',
    aspectRatio: 1,
    maxWidth: 320,
    borderRadius: radii.card,
    borderWidth: 3,
    borderColor: 'rgba(250, 247, 242, 0.9)'
  },
  noCamera: {
    ...StyleSheet.absoluteFillObject,
    alignItems: 'center',
    justifyContent: 'center',
    padding: spacing.xl
  },
  noCameraText: {
    color: colors.inkOnAccent,
    fontSize: 15,
    textAlign: 'center'
  },
  busyOverlay: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(28, 25, 23, 0.6)',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.md
  },
  busyText: {
    color: colors.inkOnAccent,
    fontSize: 15,
    fontWeight: '500'
  },
  footer: {
    padding: spacing.lg,
    gap: spacing.xs,
    backgroundColor: colors.surfaceClay,
    borderTopWidth: 1,
    borderTopColor: colors.borderSubtle
  },
  footerTitle: {
    fontSize: 15,
    fontWeight: '600',
    color: colors.inkPrimary
  },
  footerText: {
    fontSize: 13,
    color: colors.inkSecondary
  },
  locationRow: {
    gap: spacing.sm
  },
  resultRoot: {
    flex: 1
  },
  resultContent: {
    flexGrow: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: spacing.xxl,
    gap: spacing.md
  },
  resultIcon: {
    fontSize: 64,
    fontWeight: '700',
    color: colors.inkOnAccent
  },
  resultTitle: {
    fontSize: 28,
    fontWeight: '700',
    color: colors.inkOnAccent,
    textAlign: 'center'
  },
  resultMessage: {
    fontSize: 18,
    color: colors.inkOnAccent,
    textAlign: 'center'
  },
  resultDetail: {
    fontSize: 15,
    color: colors.inkOnAccent,
    opacity: 0.9,
    textAlign: 'center'
  },
  resultButton: {
    marginTop: spacing.lg,
    backgroundColor: colors.surfaceClay,
    borderRadius: radii.control,
    paddingVertical: spacing.md,
    paddingHorizontal: spacing.xxl * 2
  },
  resultButtonText: {
    fontSize: 16,
    fontWeight: '700'
  }
});
