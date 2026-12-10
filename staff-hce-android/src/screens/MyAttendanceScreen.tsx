import React, { useMemo } from 'react';
import { ActivityIndicator, FlatList, RefreshControl, StyleSheet, Text, View } from 'react-native';
import type { MyAttendance } from '../services/apiClient';
import { sortSessions, toSessionRow, todayPill, totalsLabel, type SessionRow } from '../services/attendanceFormat';
import { colors, radii, spacing, toneColors } from '../theme/tokens';

interface MyAttendanceScreenProps {
  data: MyAttendance | null;
  loading: boolean;
  error: string | null;
  onRefresh: () => void;
}

export function MyAttendanceScreen({ data, loading, error, onRefresh }: MyAttendanceScreenProps) {
  const rows = useMemo<SessionRow[]>(() => {
    const now = new Date();
    return data ? sortSessions(data.sessions).map((s) => toSessionRow(s, now)) : [];
  }, [data]);
  const pill = todayPill(data?.today);
  const tone = toneColors[pill.tone];

  const header = (
    <View>
      <Text style={styles.title}>My attendance</Text>
      <View style={styles.todayCard}>
        <Text style={styles.cardLabel}>Today</Text>
        {data ? (
          <View style={[styles.todayPill, { backgroundColor: tone.bg }]}>
            <View style={[styles.dot, { backgroundColor: tone.fg }]} />
            <Text style={[styles.todayText, { color: tone.fg }]}>{pill.label}</Text>
          </View>
        ) : loading ? (
          <ActivityIndicator color={colors.accentTerracotta} />
        ) : (
          <Text style={styles.muted}>Pull down to load.</Text>
        )}
        {data ? (
          <Text style={styles.totals}>
            Last 14 days: <Text style={styles.totalsStrong}>{totalsLabel(data.totals)}</Text>
          </Text>
        ) : null}
      </View>
      {error ? (
        <View style={styles.errorBox}>
          <Text style={styles.errorText}>{error}</Text>
        </View>
      ) : null}
      {data && rows.length > 0 ? <Text style={styles.sectionLabel}>Visits</Text> : null}
    </View>
  );

  return (
    <FlatList
      style={styles.list}
      contentContainerStyle={styles.content}
      data={rows}
      keyExtractor={(row) => row.id}
      ListHeaderComponent={header}
      ListEmptyComponent={
        data ? <Text style={[styles.muted, styles.empty]}>No visits in the last 14 days.</Text> : null
      }
      refreshControl={
        <RefreshControl refreshing={loading} onRefresh={onRefresh} colors={[colors.accentTerracotta]} />
      }
      renderItem={({ item }) => (
        <View style={styles.row}>
          <View style={styles.rowTop}>
            <Text style={styles.day}>{item.dayLabel}</Text>
            <Text style={styles.worked}>{item.workedLabel}</Text>
          </View>
          <Text style={styles.location} numberOfLines={2}>
            {item.locationName}
          </Text>
          <Text style={styles.times}>
            In {item.inLabel} · Out {item.outLabel}
          </Text>
          {item.chips.length > 0 ? (
            <View style={styles.chips}>
              {item.chips.map((chip) => (
                <View key={chip.label} style={[styles.chip, { backgroundColor: toneColors[chip.tone].bg }]}>
                  <Text style={[styles.chipText, { color: toneColors[chip.tone].fg }]}>{chip.label}</Text>
                </View>
              ))}
            </View>
          ) : null}
        </View>
      )}
    />
  );
}

const styles = StyleSheet.create({
  list: {
    flex: 1,
    backgroundColor: colors.bgCanvas
  },
  content: {
    padding: spacing.lg,
    width: '100%',
    maxWidth: 560,
    alignSelf: 'center'
  },
  title: {
    fontSize: 22,
    fontWeight: '600',
    color: colors.inkPrimary,
    marginBottom: spacing.md
  },
  todayCard: {
    backgroundColor: colors.surfaceClay,
    borderRadius: radii.card,
    padding: spacing.lg,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
    marginBottom: spacing.lg,
    gap: spacing.sm
  },
  cardLabel: {
    fontSize: 13,
    fontWeight: '600',
    color: colors.inkSecondary,
    textTransform: 'uppercase',
    letterSpacing: 0.5
  },
  todayPill: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    maxWidth: '100%',
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderRadius: radii.control,
    gap: spacing.sm
  },
  dot: {
    width: 8,
    height: 8,
    borderRadius: radii.pill
  },
  todayText: {
    fontSize: 14,
    fontWeight: '600',
    flexShrink: 1
  },
  totals: {
    fontSize: 13,
    color: colors.inkSecondary
  },
  totalsStrong: {
    color: colors.inkPrimary,
    fontWeight: '600'
  },
  sectionLabel: {
    fontSize: 13,
    fontWeight: '600',
    color: colors.inkSecondary,
    marginBottom: spacing.sm
  },
  row: {
    backgroundColor: colors.surfaceClay,
    borderRadius: radii.control,
    padding: spacing.md,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
    marginBottom: spacing.sm
  },
  rowTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'baseline',
    gap: spacing.sm
  },
  day: {
    fontSize: 15,
    fontWeight: '600',
    color: colors.inkPrimary,
    flexShrink: 1
  },
  worked: {
    fontSize: 15,
    fontWeight: '600',
    color: colors.inkPrimary,
    fontVariant: ['tabular-nums']
  },
  location: {
    fontSize: 13,
    color: colors.inkSecondary,
    marginTop: 2
  },
  times: {
    fontSize: 13,
    color: colors.inkPrimary,
    marginTop: spacing.xs,
    fontVariant: ['tabular-nums']
  },
  chips: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.xs,
    marginTop: spacing.sm
  },
  chip: {
    paddingHorizontal: spacing.sm,
    paddingVertical: 2,
    borderRadius: radii.pill
  },
  chipText: {
    fontSize: 12,
    fontWeight: '600'
  },
  muted: {
    fontSize: 13,
    color: colors.inkSecondary
  },
  empty: {
    textAlign: 'center',
    marginTop: spacing.xl
  },
  errorBox: {
    backgroundColor: colors.statusErrBg,
    borderRadius: radii.control,
    padding: spacing.md,
    marginBottom: spacing.lg
  },
  errorText: {
    color: colors.statusErr,
    fontSize: 13,
    fontWeight: '500'
  }
});
