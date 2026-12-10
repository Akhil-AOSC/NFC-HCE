import React from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { BLOCKING_ERROR_MESSAGES, type BlockingErrorCode } from '../services/apiClient';
import { colors, radii, spacing } from '../theme/tokens';

const TITLES: Record<BlockingErrorCode, string> = {
  PHONE_NOT_AUTHORISED: 'This phone is not your badge phone',
  STAFF_APP_STAFF_ONLY: 'Staff accounts only'
};

const NEXT_STEPS: Record<BlockingErrorCode, string> = {
  PHONE_NOT_AUTHORISED:
    'Your badge can only live on one phone. If you changed or reinstalled your phone, ask your branch admin to reset your phone in the Tapstead portal, then sign in again here.',
  STAFF_APP_STAFF_ONLY: 'Sign in to the Tapstead web portal instead. Staff use this app as their badge.'
};

interface BlockedScreenProps {
  code: BlockingErrorCode;
  onSignOut: () => void;
}

/** Full-screen explanation when the server refuses this phone or this account type. */
export function BlockedScreen({ code, onSignOut }: BlockedScreenProps) {
  return (
    <ScrollView style={styles.scroll} contentContainerStyle={styles.container}>
      <View style={styles.card} accessibilityRole="alert">
        <View style={styles.iconCircle}>
          <Text style={styles.icon}>!</Text>
        </View>
        <Text style={styles.title}>{TITLES[code]}</Text>
        <Text style={styles.message}>{BLOCKING_ERROR_MESSAGES[code]}</Text>
        <Text style={styles.next}>{NEXT_STEPS[code]}</Text>
        <Text style={styles.small}>This phone was signed out and will not answer kiosk taps.</Text>
        <Pressable accessibilityRole="button" style={styles.button} onPress={onSignOut}>
          <Text style={styles.buttonText}>Back to sign in</Text>
        </Pressable>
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
  card: {
    backgroundColor: colors.surfaceClay,
    borderRadius: radii.card,
    padding: spacing.xl,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
    alignItems: 'center',
    gap: spacing.md
  },
  iconCircle: {
    width: 64,
    height: 64,
    borderRadius: radii.pill,
    backgroundColor: colors.statusErrBg,
    alignItems: 'center',
    justifyContent: 'center'
  },
  icon: {
    fontSize: 32,
    fontWeight: '700',
    color: colors.statusErr
  },
  title: {
    fontSize: 22,
    fontWeight: '600',
    color: colors.inkPrimary,
    textAlign: 'center'
  },
  message: {
    fontSize: 16,
    fontWeight: '500',
    color: colors.statusErr,
    textAlign: 'center'
  },
  next: {
    fontSize: 14,
    color: colors.inkSecondary,
    textAlign: 'center',
    lineHeight: 20
  },
  small: {
    fontSize: 12,
    color: colors.inkSecondary,
    textAlign: 'center'
  },
  button: {
    alignSelf: 'stretch',
    backgroundColor: colors.accentTerracotta,
    borderRadius: radii.control,
    paddingVertical: spacing.md + 2,
    alignItems: 'center',
    marginTop: spacing.sm
  },
  buttonText: {
    color: colors.inkOnAccent,
    fontSize: 15,
    fontWeight: '600'
  }
});
