export const colors = {
  bgCanvas: '#ede6da',
  surfaceClay: '#faf7f2',
  surfaceClayMuted: '#f3ede3',
  inkPrimary: '#1c1917',
  inkSecondary: '#57534e',
  inkOnAccent: '#faf7f2',
  accentTerracotta: '#c2410c',
  accentTerracottaHover: '#9a3412',
  statusOk: '#15803d',
  statusWarn: '#b45309',
  statusErr: '#b91c1c',
  statusOkBg: 'rgba(21, 128, 61, 0.14)',
  statusWarnBg: 'rgba(180, 83, 9, 0.14)',
  statusErrBg: 'rgba(185, 28, 28, 0.14)',
  borderSubtle: 'rgba(28, 25, 23, 0.08)'
} as const;

export const spacing = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 20,
  xxl: 24
} as const;

export const radii = {
  control: 12,
  card: 20,
  pill: 999
} as const;

/** Foreground/background pairs for status pills, chips and result screens. */
export const toneColors = {
  ok: { fg: colors.statusOk, bg: colors.statusOkBg },
  warn: { fg: colors.statusWarn, bg: colors.statusWarnBg },
  err: { fg: colors.statusErr, bg: colors.statusErrBg },
  neutral: { fg: colors.inkSecondary, bg: 'rgba(87, 83, 78, 0.12)' }
} as const;
