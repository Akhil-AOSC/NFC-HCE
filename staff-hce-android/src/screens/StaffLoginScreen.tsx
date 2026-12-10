import React, { useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View
} from 'react-native';
import {
  activateStaff,
  ApiClientError,
  blockingErrorCode,
  fetchMyBadge,
  loginStaff,
  type BadgeInfo,
  type BlockingErrorCode
} from '../services/apiClient';
import { colors, radii, spacing } from '../theme/tokens';

interface StaffLoginScreenProps {
  apiBaseUrl: string;
  onApiBaseUrlChange: (url: string) => void;
  onAuthenticated: (badge: BadgeInfo, jwtToken: string, email: string) => Promise<void>;
  /** Server refused this phone or this account type: the app shows a full screen. */
  onBlocked: (code: BlockingErrorCode) => void;
  /** Message carried over from a sign-out (e.g. session ended). */
  notice?: string | null;
}

/** Only admin accounts have authenticators, and admins cannot use the staff app. */
const ADMIN_ONLY_CODES = new Set(['MFA_REQUIRED', 'MFA_ENROLLMENT_REQUIRED', 'MFA_INVALID']);

export function StaffLoginScreen({
  apiBaseUrl,
  onApiBaseUrlChange,
  onAuthenticated,
  onBlocked,
  notice
}: StaffLoginScreenProps) {
  const [mode, setMode] = useState<'LOGIN' | 'ACTIVATE'>('LOGIN');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [activationCode, setActivationCode] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async () => {
    setError(null);
    const trimmedApiUrl = apiBaseUrl.trim().replace(/\/$/, '');
    const trimmedEmail = email.trim().toLowerCase();
    if (!trimmedApiUrl) {
      setError('Enter the backend server URL.');
      return;
    }
    if (!trimmedEmail || !password) {
      setError('Enter your work email and password.');
      return;
    }
    if (mode === 'ACTIVATE' && !activationCode.trim()) {
      setError('Enter the activation code issued by your administrator.');
      return;
    }
    if (mode === 'ACTIVATE' && (password.length < 10 || !/[A-Za-z]/.test(password) || !/\d/.test(password))) {
      setError('Your new password must be at least 10 characters and include a letter and a number.');
      return;
    }

    setLoading(true);
    try {
      const auth =
        mode === 'ACTIVATE'
          ? await activateStaff(trimmedApiUrl, trimmedEmail, activationCode.trim().toUpperCase(), password)
          : await loginStaff(trimmedApiUrl, trimmedEmail, password);

      const badge = await fetchMyBadge(trimmedApiUrl, auth.token);
      await onAuthenticated(badge, auth.token, trimmedEmail);
    } catch (err) {
      const blocked = blockingErrorCode(err);
      if (blocked) {
        onBlocked(blocked);
        return;
      }
      if (err instanceof ApiClientError && ADMIN_ONLY_CODES.has(err.code)) {
        onBlocked('STAFF_APP_STAFF_ONLY');
        return;
      }
      if (err instanceof ApiClientError) {
        if (err.code === 'LOGIN_REQUIRED') setMode('LOGIN');
        setError(err.message);
      } else {
        setError(err instanceof Error ? err.message : 'Could not set up the badge on this phone.');
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView
        style={styles.flex}
        contentContainerStyle={styles.container}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
      >
        {notice ? (
          <View style={[styles.errorBox, styles.noticeBox]}>
            <Text style={styles.errorText}>{notice}</Text>
          </View>
        ) : null}
        <View style={styles.card}>
          <Text style={styles.title}>Tapstead Badge</Text>
          <Text style={styles.subtitle}>
            Sign in once to put your badge on this phone. New staff: use the activation code from your administrator.
          </Text>

          <View style={styles.tabRow}>
            <Pressable
              accessibilityRole="button"
              onPress={() => setMode('LOGIN')}
              style={[styles.tab, mode === 'LOGIN' && styles.tabActive]}
            >
              <Text style={[styles.tabText, mode === 'LOGIN' && styles.tabTextActive]}>
                Sign in
              </Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              onPress={() => setMode('ACTIVATE')}
              style={[styles.tab, mode === 'ACTIVATE' && styles.tabActive]}
            >
              <Text style={[styles.tabText, mode === 'ACTIVATE' && styles.tabTextActive]}>
                First-time activation
              </Text>
            </Pressable>
          </View>

          <Text style={styles.label}>Backend server URL</Text>
          <TextInput
            accessibilityLabel="Backend server URL"
            autoCapitalize="none"
            autoCorrect={false}
            keyboardType="url"
            placeholder="https://your-backend-address"
            placeholderTextColor={colors.inkSecondary}
            style={styles.input}
            value={apiBaseUrl}
            onChangeText={onApiBaseUrlChange}
          />

          <Text style={styles.label}>Work email</Text>
          <TextInput
            accessibilityLabel="Work email"
            autoCapitalize="none"
            autoComplete="email"
            keyboardType="email-address"
            placeholder="name@company.com"
            placeholderTextColor={colors.inkSecondary}
            style={styles.input}
            value={email}
            onChangeText={setEmail}
          />

          {mode === 'ACTIVATE' && (
            <>
              <Text style={styles.label}>Activation code</Text>
              <TextInput
                accessibilityLabel="Activation code"
                autoCapitalize="characters"
                placeholder="XXXX-XXXX-XXXX"
                placeholderTextColor={colors.inkSecondary}
                style={styles.input}
                value={activationCode}
                onChangeText={setActivationCode}
              />
            </>
          )}

          <Text style={styles.label}>{mode === 'ACTIVATE' ? 'Create password' : 'Password'}</Text>
          <TextInput
            accessibilityLabel="Password"
            autoCapitalize="none"
            secureTextEntry
            placeholder={mode === 'ACTIVATE' ? 'At least 10 characters, a letter and a number' : ''}
            placeholderTextColor={colors.inkSecondary}
            style={styles.input}
            value={password}
            onChangeText={setPassword}
          />
          {mode === 'ACTIVATE' && (
            <Text style={styles.hint}>At least 10 characters, with at least one letter and one number.</Text>
          )}

          {error && (
            <View style={styles.errorBox}>
              <Text style={styles.errorText}>{error}</Text>
            </View>
          )}

          <Pressable
            accessibilityRole="button"
            disabled={loading}
            onPress={() => void handleSubmit()}
            style={[styles.button, loading && styles.buttonDisabled]}
          >
            {loading ? (
              <ActivityIndicator color={colors.inkOnAccent} />
            ) : (
              <Text style={styles.buttonText}>
                {mode === 'ACTIVATE' ? 'Activate & provision badge' : 'Sign in & provision'}
              </Text>
            )}
          </Pressable>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  flex: {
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
  noticeBox: {
    marginBottom: spacing.md
  },
  card: {
    backgroundColor: colors.surfaceClay,
    borderRadius: radii.card,
    padding: spacing.xl,
    borderWidth: 1,
    borderColor: colors.borderSubtle
  },
  title: {
    fontSize: 24,
    fontWeight: '600',
    color: colors.inkPrimary,
    marginBottom: spacing.xs
  },
  subtitle: {
    fontSize: 14,
    color: colors.inkSecondary,
    marginBottom: spacing.xl
  },
  tabRow: {
    flexDirection: 'row',
    backgroundColor: colors.surfaceClayMuted,
    borderRadius: radii.control,
    padding: spacing.xs,
    marginBottom: spacing.lg
  },
  tab: {
    flex: 1,
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.xs,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radii.control
  },
  tabActive: {
    backgroundColor: colors.surfaceClay
  },
  tabText: {
    textAlign: 'center',
    fontSize: 14,
    fontWeight: '500',
    color: colors.inkSecondary
  },
  tabTextActive: {
    color: colors.inkPrimary
  },
  hint: {
    color: colors.inkSecondary,
    fontSize: 13,
    marginTop: 6
  },
  label: {
    fontSize: 13,
    fontWeight: '500',
    color: colors.inkPrimary,
    marginBottom: spacing.xs
  },
  input: {
    backgroundColor: colors.surfaceClayMuted,
    borderRadius: radii.control,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.md,
    fontSize: 15,
    color: colors.inkPrimary,
    marginBottom: spacing.md,
    borderWidth: 1,
    borderColor: colors.borderSubtle
  },
  errorBox: {
    backgroundColor: colors.statusErrBg,
    borderRadius: radii.control,
    padding: spacing.md,
    marginBottom: spacing.md
  },
  errorText: {
    color: colors.statusErr,
    fontSize: 13,
    fontWeight: '500'
  },
  button: {
    backgroundColor: colors.accentTerracotta,
    borderRadius: radii.control,
    paddingVertical: spacing.md + 2,
    alignItems: 'center',
    marginTop: spacing.xs
  },
  buttonDisabled: {
    opacity: 0.7
  },
  buttonText: {
    color: colors.inkOnAccent,
    fontSize: 15,
    fontWeight: '600'
  }
});
