import { StatusBar } from 'expo-status-bar';
import React, { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, SafeAreaView, StyleSheet, Text, View } from 'react-native';
import { StaffLoginScreen } from './screens/StaffLoginScreen';
import { VirtualBadgeScreen } from './screens/VirtualBadgeScreen';
import {
  BLOCKING_ERROR_MESSAGES,
  blockingErrorCode,
  configureClientIdentity,
  DEFAULT_API_URL,
  fetchMyBadge,
  isAuthRevoked,
  normalizeBaseUrl,
  type BadgeInfo
} from './services/apiClient';
import {
  clearProvisionedBadge,
  getClientIdentity,
  getDeviceNfcStatus,
  getRotatingQr,
  loadApiUrl,
  loadSession,
  provisionHceBadge,
  saveApiUrl,
  type NfcStatus
} from './services/hceBridge';
import { colors } from './theme/tokens';

// Every request carries X-Client / X-Install-Id / X-Device-Name (one phone per person).
configureClientIdentity(getClientIdentity);

export function App() {
  const [booting, setBooting] = useState(true);
  const [apiBaseUrl, setApiBaseUrl] = useState(DEFAULT_API_URL);
  const [badge, setBadge] = useState<BadgeInfo | null>(null);
  const [session, setSession] = useState<{ email: string; jwtToken: string } | null>(null);
  const [offline, setOffline] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [nfcStatus, setNfcStatus] = useState<NfcStatus>({ supported: false, enabled: false, provisioned: false });

  const refreshNfc = useCallback(async () => {
    setNfcStatus(await getDeviceNfcStatus());
  }, []);

  const signOut = useCallback(async (message?: string) => {
    await clearProvisionedBadge();
    setBadge(null);
    setSession(null);
    setOffline(false);
    setNotice(message ?? null);
    await refreshNfc();
  }, [refreshNfc]);

  /** Re-syncs the badge with the server; signs out if the account, session or badge was revoked. */
  const syncBadge = useCallback(
    async (url: string, current: { email: string; jwtToken: string }) => {
      try {
        const latest = await fetchMyBadge(url, current.jwtToken);
        await provisionHceBadge(current.email, current.jwtToken, latest);
        setBadge(latest);
        setOffline(false);
      } catch (err) {
        const blocked = blockingErrorCode(err);
        if (blocked) {
          await signOut(BLOCKING_ERROR_MESSAGES[blocked]);
          return;
        }
        if (isAuthRevoked(err)) {
          await signOut('Your badge was revoked or your session ended. Sign in again.');
          return;
        }
        // Offline: the phone keeps answering taps with the stored badge; the kiosk verifies online.
        setOffline(true);
      }
      await refreshNfc();
    },
    [refreshNfc, signOut]
  );

  useEffect(() => {
    void (async () => {
      try {
        const url = await loadApiUrl();
        setApiBaseUrl(url);
        await refreshNfc();
        const stored = await loadSession();
        if (stored) {
          setSession(stored);
          await syncBadge(url, stored);
        }
      } finally {
        setBooting(false);
      }
    })();
  }, [refreshNfc, syncBadge]);

  if (booting) {
    return (
      <SafeAreaView style={styles.center}>
        <StatusBar style="dark" />
        <ActivityIndicator size="large" color={colors.accentTerracotta} />
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.root}>
      <StatusBar style="dark" />
      {session && (badge || nfcStatus.provisioned) ? (
        <VirtualBadgeScreen
          fullName={badge?.fullName ?? session.email}
          employeeId={badge?.rftiEmployeeId ?? ''}
          offline={offline}
          nfcSupported={nfcStatus.supported}
          nfcEnabled={nfcStatus.enabled}
          loadQr={getRotatingQr}
          onRefresh={() => void syncBadge(apiBaseUrl, session)}
          onSignOut={() => void signOut()}
        />
      ) : (
        <View style={styles.root}>
          {notice && <Text style={styles.notice}>{notice}</Text>}
          <StaffLoginScreen
            apiBaseUrl={apiBaseUrl}
            onApiBaseUrlChange={setApiBaseUrl}
            onAuthenticated={async (nextBadge, jwtToken, email) => {
              const url = normalizeBaseUrl(apiBaseUrl);
              await saveApiUrl(url);
              await provisionHceBadge(email, jwtToken, nextBadge);
              setBadge(nextBadge);
              setSession({ email, jwtToken });
              setNotice(null);
              await refreshNfc();
            }}
          />
        </View>
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: colors.bgCanvas
  },
  center: {
    flex: 1,
    backgroundColor: colors.bgCanvas,
    justifyContent: 'center',
    alignItems: 'center'
  },
  notice: {
    marginTop: 24,
    marginHorizontal: 20,
    color: colors.statusErr,
    fontSize: 13,
    textAlign: 'center'
  }
});

export default App;
