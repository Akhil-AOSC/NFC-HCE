import { NativeModules } from 'react-native';
import * as Keychain from 'react-native-keychain';

const KEYCHAIN_SERVICE = 'com.rftihce.badge';

interface HceBridgeNative {
  setCardToken(token: string): Promise<boolean>;
  clearCardToken(): Promise<boolean>;
  getNfcStatus(): Promise<{ supported: boolean; enabled: boolean }>;
}

const nativeBridge: HceBridgeNative | undefined = NativeModules.HceBridge;

export async function provisionHceBadge(
  email: string,
  cardToken: string,
  jwtToken: string
): Promise<void> {
  await Keychain.setGenericPassword(email, JSON.stringify({ cardToken, jwtToken }), {
    service: KEYCHAIN_SERVICE
  });
  if (nativeBridge) {
    await nativeBridge.setCardToken(cardToken);
  }
}

export async function loadProvisionedBadge(): Promise<{
  email: string;
  cardToken: string;
  jwtToken: string;
} | null> {
  const creds = await Keychain.getGenericPassword({ service: KEYCHAIN_SERVICE });
  if (!creds) return null;
  try {
    const parsed = JSON.parse(creds.password) as { cardToken?: string; jwtToken?: string };
    if (!parsed.cardToken || !parsed.jwtToken) return null;
    return {
      email: creds.username,
      cardToken: parsed.cardToken,
      jwtToken: parsed.jwtToken
    };
  } catch {
    return null;
  }
}

export async function clearProvisionedBadge(): Promise<void> {
  await Keychain.resetGenericPassword({ service: KEYCHAIN_SERVICE });
  if (nativeBridge) {
    await nativeBridge.clearCardToken();
  }
}

export async function getDeviceNfcStatus(): Promise<{ supported: boolean; enabled: boolean }> {
  if (!nativeBridge) {
    return { supported: false, enabled: false };
  }
  return nativeBridge.getNfcStatus();
}
