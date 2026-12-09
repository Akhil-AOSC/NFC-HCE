import { StatusBar } from 'expo-status-bar';
import React, { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, SafeAreaView, StyleSheet, View } from 'react-native';
import { StaffLoginScreen } from './screens/StaffLoginScreen';
import { VirtualBadgeScreen } from './screens/VirtualBadgeScreen';
import { fetchMyBadge, type BadgeInfo } from './services/apiClient';
import {
  clearProvisionedBadge,
  getDeviceNfcStatus,
  loadProvisionedBadge,
  provisionHceBadge
} from './services/hceBridge';
import { colors } from './theme/tokens';

const DEFAULT_API_URL = 'https://w4m4p572-4001.inc1.devtunnels.ms';

export function App() {
  const [booting, setBooting] = useState(true);
  const [apiBaseUrl, setApiBaseUrl] = useState(DEFAULT_API_URL);
  const [badge, setBadge] = useState<BadgeInfo | null>(null);
  const [jwtToken, setJwtToken] = useState<string | null>(null);
  const [email, setEmail] = useState<string | null>(null);
  const [nfcStatus, setNfcStatus] = useState({ supported: false, enabled: false });

  const refreshNfc = useCallback(async () => {
    setNfcStatus(await getDeviceNfcStatus());
  }, []);

  useEffect(() => {
    void (async () => {
      try {
        await refreshNfc();
        const stored = await loadProvisionedBadge();
        if (stored) {
          setJwtToken(stored.jwtToken);
          setEmail(stored.email);
          try {
            const latest = await fetchMyBadge(apiBaseUrl, stored.jwtToken);
            setBadge(latest);
            await provisionHceBadge(stored.email, latest.cardToken, stored.jwtToken);
          } catch {
            setBadge({
              staffId: 'local',
              rftiEmployeeId: 'OFFLINE',
              fullName: stored.email,
              status: 'ACTIVE',
              cardToken: stored.cardToken
            });
          }
        }
      } finally {
        setBooting(false);
      }
    })();
  }, [apiBaseUrl, refreshNfc]);

  const handleRefresh = useCallback(async () => {
    await refreshNfc();
    if (!jwtToken || !email) return;
    try {
      const latest = await fetchMyBadge(apiBaseUrl, jwtToken);
      setBadge(latest);
      await provisionHceBadge(email, latest.cardToken, jwtToken);
    } catch {
      // Keep existing state if offline
    }
  }, [apiBaseUrl, email, jwtToken, refreshNfc]);

  const handleSignOut = useCallback(async () => {
    await clearProvisionedBadge();
    setBadge(null);
    setJwtToken(null);
    setEmail(null);
  }, []);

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
      {badge ? (
        <VirtualBadgeScreen
          badge={badge}
          nfcSupported={nfcStatus.supported}
          nfcEnabled={nfcStatus.enabled}
          onRefresh={() => void handleRefresh()}
          onSignOut={() => void handleSignOut()}
        />
      ) : (
        <View style={styles.root}>
          <StaffLoginScreen
            apiBaseUrl={apiBaseUrl}
            onApiBaseUrlChange={setApiBaseUrl}
            onAuthenticated={(nextBadge, nextJwt, nextEmail) => {
              setBadge(nextBadge);
              setJwtToken(nextJwt);
              setEmail(nextEmail);
              void refreshNfc();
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
  }
});

export default App;
