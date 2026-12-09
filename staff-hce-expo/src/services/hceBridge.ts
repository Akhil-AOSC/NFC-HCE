import * as SecureStore from 'expo-secure-store';
import { NativeModules } from 'react-native';

const STORAGE_KEY = 'rfti_staff_badge_session';

export interface ProvisionedBadge {
  email: string;
  cardToken: string;
  jwtToken: string;
}

interface HceNativeBridge {
  setCardToken(cardToken: string | null): Promise<boolean>;
  isNfcEnabled(): Promise<{ supported: boolean; enabled: boolean }>;
}

const nativeBridge = NativeModules.HceBridge as HceNativeBridge | undefined;

export async function provisionHceBadge(
  email: string,
  cardToken: string,
  jwtToken: string
): Promise<void> {
  const payload: ProvisionedBadge = { email, cardToken, jwtToken };
  await SecureStore.setItemAsync(STORAGE_KEY, JSON.stringify(payload));
  await nativeBridge?.setCardToken(cardToken);
}

export async function loadProvisionedBadge(): Promise<ProvisionedBadge | null> {
  const raw = await SecureStore.getItemAsync(STORAGE_KEY);
  if (!raw) return null;
  try {
    return JSON.parse(raw) as ProvisionedBadge;
  } catch {
    return null;
  }
}

export async function clearProvisionedBadge(): Promise<void> {
  await SecureStore.deleteItemAsync(STORAGE_KEY);
  await nativeBridge?.setCardToken(null);
}

export async function getDeviceNfcStatus(): Promise<{ supported: boolean; enabled: boolean }> {
  if (!nativeBridge) {
    return { supported: false, enabled: false };
  }
  return nativeBridge.isNfcEnabled();
}
