import React, { useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import QRCode from 'react-native-qrcode-svg';
import type { Tone } from '../services/attendanceFormat';
import { colors, radii, spacing, toneColors } from '../theme/tokens';

interface VirtualBadgeScreenProps {
  fullName: string;
  employeeId: string;
  offline: boolean;
  nfcSupported: boolean;
  nfcEnabled: boolean;
  /** Today's attendance (from /api/me/attendance), e.g. "In since 9:02 am · Sydney Office". */
  todayLabel: string | null;
  todayTone: Tone;
  /** Returns the current rotating QR value (changes every qrStepSeconds) or null if unavailable. */
  loadQr: () => Promise<{ value: string; secondsLeft: number } | null>;
  onRefresh: () => void;
  onSignOut: () => void;
}

export function VirtualBadgeScreen({
  fullName,
  employeeId,
  offline,
  nfcSupported,
  nfcEnabled,
  todayLabel,
  todayTone,
  loadQr,
  onRefresh,
  onSignOut
}: VirtualBadgeScreenProps) {
  const [qr, setQr] = useState<{ value: string; secondsLeft: number } | null>(null);
  const { width } = useWindowDimensions();
  // Card padding + screen padding on both sides; keep the QR comfortably scannable on 360dp phones.
  const qrSize = Math.max(160, Math.min(240, Math.floor(width - 2 * spacing.lg - 2 * spacing.xl - 2 * spacing.lg)));

  useEffect(() => {
    let active = true;
    const tick = async () => {
      const next = await loadQr();
      if (active) setQr(next);
    };
    void tick();
    const timer = setInterval(() => void tick(), 1000);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [loadQr]);

  const hceReady = nfcSupported && nfcEnabled;
  const statusLabel = !nfcSupported
    ? 'NFC unavailable (use QR)'
    : !nfcEnabled
      ? 'Turn on NFC to tap'
      : offline
        ? 'Tap ready (offline)'
        : 'Tap ready';
  const nfcTone: Tone = hceReady ? 'ok' : 'warn';
  const today = toneColors[todayTone];

  return (
    <ScrollView style={styles.scroll} contentContainerStyle={styles.container}>
      <View style={styles.badgeCard}>
        <View style={styles.headerRow}>
          <View style={styles.identity}>
            <Text style={styles.name} numberOfLines={3}>
              {fullName}
            </Text>
            {employeeId ? <Text style={styles.empId}>{employeeId}</Text> : null}
          </View>
          <View style={[styles.statusPill, { backgroundColor: toneColors[nfcTone].bg }]}>
            <View style={[styles.statusDot, { backgroundColor: toneColors[nfcTone].fg }]} />
            <Text style={[styles.statusText, { color: toneColors[nfcTone].fg }]}>{statusLabel}</Text>
          </View>
        </View>

        {todayLabel ? (
          <View style={[styles.todayPill, { backgroundColor: today.bg }]} accessibilityLabel={`Today: ${todayLabel}`}>
            <View style={[styles.statusDot, { backgroundColor: today.fg }]} />
            <Text style={[styles.todayText, { color: today.fg }]}>{todayLabel}</Text>
          </View>
        ) : null}

        <View style={styles.qrFrame}>
          {qr ? (
            <>
              <QRCode value={qr.value} size={qrSize} color={colors.inkPrimary} backgroundColor={colors.surfaceClay} />
              <Text style={styles.qrHint}>QR changes in {qr.secondsLeft}s. Screenshots stop working.</Text>
            </>
          ) : (
            <Text style={styles.qrHint}>QR unavailable on this build.</Text>
          )}
        </View>

        <View style={styles.unlockHint}>
          <Text style={styles.unlockTitle}>Unlock your phone to tap</Text>
          <Text style={styles.unlockText}>
            Hold the back of your unlocked phone to the kiosk reader, or show this QR to the kiosk camera.
          </Text>
        </View>

        <View style={styles.actionsRow}>
          <Pressable accessibilityRole="button" onPress={onRefresh} style={styles.secondaryButton}>
            <Text style={styles.secondaryButtonText}>Sync status</Text>
          </Pressable>
          <Pressable accessibilityRole="button" onPress={onSignOut} style={styles.secondaryButton}>
            <Text style={styles.secondaryButtonText}>Sign out</Text>
          </Pressable>
        </View>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  scroll: {
    flex: 1,
    backgroundColor: colors.bgCanvas
  },
  container: {
    flexGrow: 1,
    justifyContent: 'center',
    padding: spacing.lg,
    width: '100%',
    maxWidth: 520,
    alignSelf: 'center'
  },
  badgeCard: {
    backgroundColor: colors.surfaceClay,
    borderRadius: radii.card,
    padding: spacing.xl,
    borderWidth: 1,
    borderColor: colors.borderSubtle
  },
  headerRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    marginBottom: spacing.md,
    gap: spacing.md
  },
  identity: {
    flexShrink: 1,
    flexGrow: 1,
    flexBasis: 160,
    minWidth: 0
  },
  name: {
    fontSize: 22,
    fontWeight: '600',
    color: colors.inkPrimary,
    flexShrink: 1
  },
  empId: {
    fontSize: 14,
    color: colors.inkSecondary,
    marginTop: spacing.xs,
    fontVariant: ['tabular-nums']
  },
  statusPill: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs + 2,
    borderRadius: radii.pill,
    gap: spacing.sm,
    flexShrink: 0
  },
  statusDot: {
    width: 8,
    height: 8,
    borderRadius: radii.pill
  },
  statusText: {
    fontSize: 12,
    fontWeight: '600'
  },
  todayPill: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    maxWidth: '100%',
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderRadius: radii.control,
    gap: spacing.sm,
    marginBottom: spacing.lg
  },
  todayText: {
    fontSize: 13,
    fontWeight: '600',
    flexShrink: 1
  },
  qrFrame: {
    backgroundColor: colors.surfaceClayMuted,
    borderRadius: radii.card,
    padding: spacing.lg,
    alignItems: 'center',
    marginBottom: spacing.lg,
    borderWidth: 1,
    borderColor: colors.borderSubtle
  },
  qrHint: {
    marginTop: spacing.md,
    fontSize: 13,
    color: colors.inkSecondary,
    textAlign: 'center'
  },
  unlockHint: {
    marginBottom: spacing.lg
  },
  unlockTitle: {
    fontSize: 14,
    fontWeight: '600',
    color: colors.inkPrimary,
    marginBottom: spacing.xs
  },
  unlockText: {
    fontSize: 13,
    color: colors.inkSecondary
  },
  actionsRow: {
    flexDirection: 'row',
    gap: spacing.md
  },
  secondaryButton: {
    flex: 1,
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
  }
});
