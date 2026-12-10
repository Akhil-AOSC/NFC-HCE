import React, { useCallback, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Svg, { Circle, Path, Rect } from 'react-native-svg';
import { useMyAttendance } from '../hooks/useMyAttendance';
import { todayPill } from '../services/attendanceFormat';
import { colors, radii, spacing } from '../theme/tokens';
import { DoorScanScreen } from './DoorScanScreen';
import { MyAttendanceScreen } from './MyAttendanceScreen';
import { VirtualBadgeScreen } from './VirtualBadgeScreen';

type TabKey = 'badge' | 'attendance' | 'door';

const TABS: Array<{ key: TabKey; label: string }> = [
  { key: 'badge', label: 'Badge' },
  { key: 'attendance', label: 'My attendance' },
  { key: 'door', label: 'Scan door QR' }
];

function TabIcon({ tab, color }: { tab: TabKey; color: string }) {
  return (
    <Svg width={22} height={22} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={2} strokeLinecap="round">
      {tab === 'badge' ? (
        <>
          <Rect x={5} y={2} width={14} height={20} rx={3} />
          <Circle cx={12} cy={10} r={3} />
          <Path d="M8.5 17h7" />
        </>
      ) : tab === 'attendance' ? (
        <>
          <Rect x={3} y={4} width={18} height={17} rx={3} />
          <Path d="M3 9h18M8 2v4M16 2v4M7.5 14h3M7.5 17.5h6" />
        </>
      ) : (
        <>
          <Rect x={3} y={3} width={7} height={7} rx={1.5} />
          <Rect x={14} y={3} width={7} height={7} rx={1.5} />
          <Rect x={3} y={14} width={7} height={7} rx={1.5} />
          <Path d="M14 14h3v3M21 14v7M14 21h3" />
        </>
      )}
    </Svg>
  );
}

interface MainTabsProps {
  apiBaseUrl: string;
  jwtToken: string;
  fullName: string;
  employeeId: string;
  offline: boolean;
  nfcSupported: boolean;
  nfcEnabled: boolean;
  loadQr: () => Promise<{ value: string; secondsLeft: number } | null>;
  onSyncBadge: () => void;
  onSignOut: () => void;
  /** Session ended / phone not authorised. Returns true when the app handled it. */
  onAuthError: (err: unknown) => boolean;
}

export function MainTabs(props: MainTabsProps) {
  const [tab, setTab] = useState<TabKey>('badge');
  const attendance = useMyAttendance({
    apiBaseUrl: props.apiBaseUrl,
    jwtToken: props.jwtToken,
    onAuthError: props.onAuthError
  });
  const pill = attendance.data ? todayPill(attendance.data.today) : null;
  const { refresh } = attendance;

  const onSync = useCallback(() => {
    props.onSyncBadge();
    void refresh();
  }, [props, refresh]);

  return (
    <View style={styles.root}>
      {attendance.banner ? (
        <Pressable
          accessibilityRole="alert"
          accessibilityLiveRegion="polite"
          onPress={attendance.dismissBanner}
          style={styles.banner}
        >
          <Text style={styles.bannerText}>{attendance.banner}</Text>
        </Pressable>
      ) : null}

      <View style={styles.content}>
        {tab === 'badge' ? (
          <VirtualBadgeScreen
            fullName={props.fullName}
            employeeId={props.employeeId}
            offline={props.offline}
            nfcSupported={props.nfcSupported}
            nfcEnabled={props.nfcEnabled}
            todayLabel={pill?.label ?? null}
            todayTone={pill?.tone ?? 'neutral'}
            loadQr={props.loadQr}
            onRefresh={onSync}
            onSignOut={props.onSignOut}
          />
        ) : tab === 'attendance' ? (
          <MyAttendanceScreen
            data={attendance.data}
            loading={attendance.loading}
            error={attendance.error}
            onRefresh={() => void refresh({ showSpinner: true })}
          />
        ) : (
          <DoorScanScreen
            apiBaseUrl={props.apiBaseUrl}
            jwtToken={props.jwtToken}
            onAuthError={props.onAuthError}
            onRecorded={() => void refresh({ silent: true })}
          />
        )}
      </View>

      <View style={styles.tabBar} accessibilityRole="tablist">
        {TABS.map((t) => {
          const active = t.key === tab;
          return (
            <Pressable
              key={t.key}
              accessibilityRole="tab"
              accessibilityState={{ selected: active }}
              accessibilityLabel={t.label}
              onPress={() => setTab(t.key)}
              style={styles.tab}
            >
              <View style={[styles.tabIndicator, active && styles.tabIndicatorActive]}>
                <TabIcon tab={t.key} color={active ? colors.accentTerracotta : colors.inkSecondary} />
              </View>
              <Text style={[styles.tabLabel, active && styles.tabActiveText]} numberOfLines={1} adjustsFontSizeToFit>
                {t.label}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: colors.bgCanvas
  },
  content: {
    flex: 1
  },
  banner: {
    marginHorizontal: spacing.lg,
    marginTop: spacing.sm,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    borderRadius: radii.control,
    backgroundColor: colors.statusOk
  },
  bannerText: {
    color: colors.inkOnAccent,
    fontSize: 14,
    fontWeight: '600',
    textAlign: 'center'
  },
  tabBar: {
    flexDirection: 'row',
    backgroundColor: colors.surfaceClay,
    borderTopWidth: 1,
    borderTopColor: colors.borderSubtle,
    paddingTop: spacing.xs,
    paddingBottom: spacing.sm
  },
  tab: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: spacing.xs,
    minHeight: 56
  },
  tabIndicator: {
    paddingHorizontal: spacing.lg,
    paddingVertical: 2,
    borderRadius: radii.pill,
    marginBottom: 2
  },
  tabIndicatorActive: {
    backgroundColor: 'rgba(194, 65, 12, 0.14)'
  },
  tabLabel: {
    fontSize: 12,
    fontWeight: '500',
    color: colors.inkSecondary
  },
  tabActiveText: {
    color: colors.accentTerracotta,
    fontWeight: '600'
  }
});
