import React, { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import QRCode from 'react-native-qrcode-svg';
import { colors, radii, spacing } from '../theme/tokens';

interface VirtualBadgeScreenProps {
  fullName: string;
  employeeId: string;
  offline: boolean;
  nfcSupported: boolean;
  nfcEnabled: boolean;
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
  loadQr,
  onRefresh,
  onSignOut
}: VirtualBadgeScreenProps) {
  const [qr, setQr] = useState<{ value: string; secondsLeft: number } | null>(null);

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
  const statusColor = hceReady ? colors.statusOk : colors.statusWarn;
  const statusBg = hceReady ? colors.statusOkBg : colors.statusWarnBg;

  return (
    <View style={styles.container}>
      <View style={styles.badgeCard}>
        <View style={styles.headerRow}>
          <View>
            <Text style={styles.name}>{fullName}</Text>
            {employeeId ? <Text style={styles.empId}>{employeeId}</Text> : null}
          </View>
          <View style={[styles.statusPill, { backgroundColor: statusBg }]}>
            <View style={[styles.statusDot, { backgroundColor: statusColor }]} />
            <Text style={[styles.statusText, { color: statusColor }]}>{statusLabel}</Text>
          </View>
        </View>

        <View style={styles.qrFrame}>
          {qr ? (
            <>
              <QRCode value={qr.value} size={180} color={colors.inkPrimary} backgroundColor={colors.surfaceClay} />
              <Text style={styles.qrHint}>QR changes in {qr.secondsLeft}s. Screenshots stop working.</Text>
            </>
          ) : (
            <Text style={styles.qrHint}>QR unavailable on this build.</Text>
          )}
          <Text style={styles.qrHint}>Unlock your phone and hold it to the kiosk reader, or show this QR.</Text>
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
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.bgCanvas,
    justifyContent: 'center',
    padding: spacing.xl
  },
  badgeCard: {
    backgroundColor: colors.surfaceClay,
    borderRadius: radii.card,
    padding: spacing.xxl,
    borderWidth: 1,
    borderColor: colors.borderSubtle
  },
  headerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    marginBottom: spacing.xl,
    gap: spacing.md
  },
  name: {
    fontSize: 22,
    fontWeight: '600',
    color: colors.inkPrimary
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
    gap: spacing.sm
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
  qrFrame: {
    backgroundColor: colors.surfaceClayMuted,
    borderRadius: radii.card,
    padding: spacing.xl,
    alignItems: 'center',
    marginBottom: spacing.xl,
    borderWidth: 1,
    borderColor: colors.borderSubtle
  },
  qrHint: {
    marginTop: spacing.md,
    fontSize: 13,
    color: colors.inkSecondary,
    textAlign: 'center'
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
