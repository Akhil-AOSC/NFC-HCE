import React, { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, SafeAreaView, StatusBar, StyleSheet } from 'react-native';
import { BlockedScreen } from './screens/BlockedScreen';
import { MainTabs } from './screens/MainTabs';
import { StaffLoginScreen } from './screens/StaffLoginScreen';
import {
  blockingErrorCode,
  configureClientIdentity,
  DEFAULT_API_URL,
  fetchMyBadge,
  isAuthRevoked,
  normalizeBaseUrl,
  type BadgeInfo,
  type BlockingErrorCode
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
  const [blocked, setBlocked] = useState<BlockingErrorCode | null>(null);
  const [nfcStatus, setNfcStatus] = useState<NfcStatus>({ supported: false, enabled: false, provisioned: false });

  const refreshNfc = useCallback(async () => {
    setNfcStatus(await getDeviceNfcStatus());
  }, []);

  const signOut = useCallback(
    async (message?: string) => {
      await clearProvisionedBadge();
      setBadge(null);
      setSession(null);
      setOffline(false);
      setNotice(message ?? null);
      await refreshNfc();
    },
    [refreshNfc]
  );

  /** Phone not authorised / staff-only: sign out (the phone stops answering taps) and show a full screen. */
  const block = useCallback(
    (code: BlockingErrorCode) => {
      setBlocked(code);
      void signOut();
    },
    [signOut]
  );

  /** Shared handler for auth failures from any screen. Returns true when the error was handled. */
  const handleAuthError = useCallback(
    (err: unknown): boolean => {
      const code = blockingErrorCode(err);
      if (code) {
        block(code);
        return true;
      }
      if (isAuthRevoked(err)) {
        void signOut('Your badge was revoked or your session ended. Sign in again.');
        return true;
      }
      return false;
    },
    [block, signOut]
  );

  /** Re-syncs the badge with the server; signs out if the account, session or badge was revoked. */
  const syncBadge = useCallback(
    async (url: string, current: { email: string; jwtToken: string }) => {
      try {
        const latest = await fetchMyBadge(url, current.jwtToken);
        await provisionHceBadge(current.email, current.jwtToken, latest);
        setBadge(latest);
        setOffline(false);
      } catch (err) {
        if (handleAuthError(err)) return;
        // Offline: the phone keeps answering taps with the stored badge; the kiosk verifies online.
        setOffline(true);
      }
      await refreshNfc();
    },
    [handleAuthError, refreshNfc]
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
    // Boot once.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  let content: React.ReactNode;
  if (booting) {
    content = <ActivityIndicator style={styles.center} size="large" color={colors.accentTerracotta} />;
  } else if (blocked) {
    content = (
      <BlockedScreen
        code={blocked}
        onSignOut={() => {
          setBlocked(null);
          void signOut();
        }}
      />
    );
  } else if (session && (badge || nfcStatus.provisioned)) {
    content = (
      <MainTabs
        apiBaseUrl={apiBaseUrl}
        jwtToken={session.jwtToken}
        fullName={badge?.fullName ?? session.email}
        employeeId={badge?.rftiEmployeeId ?? ''}
        offline={offline}
        nfcSupported={nfcStatus.supported}
        nfcEnabled={nfcStatus.enabled}
        loadQr={getRotatingQr}
        onSyncBadge={() => void syncBadge(apiBaseUrl, session)}
        onSignOut={() => void signOut()}
        onAuthError={handleAuthError}
      />
    );
  } else {
    content = (
      <StaffLoginScreen
        apiBaseUrl={apiBaseUrl}
        onApiBaseUrlChange={setApiBaseUrl}
        notice={notice}
        onBlocked={block}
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
    );
  }

  return (
    <SafeAreaView style={styles.root}>
      <StatusBar barStyle="dark-content" backgroundColor={colors.bgCanvas} />
      {content}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: colors.bgCanvas
  },
  center: {
    flex: 1
  }
});

export default App;
