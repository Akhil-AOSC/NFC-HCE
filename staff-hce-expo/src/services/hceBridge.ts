import * as SecureStore from 'expo-secure-store';
import { NativeModules, Platform } from 'react-native';
import { DEFAULT_API_URL, type BadgeInfo, type ClientIdentity } from './apiClient';
import { buildDeviceName, createInstallId, isInstallId } from './clientIdentity';
import { base64ToBytes, currentRotatingQr } from './hceCrypto';

/**
 * Expo build: the badge (id + secret) is kept in expo-secure-store (Android Keystore backed) and the
 * rotating QR is generated in JS. Phone NFC taps (HCE) need the native module that only the
 * staff-hce-android build includes; when it is present this bridge uses the same native API.
 */

const SESSION_KEY = 'rfti_staff_session';
const BADGE_KEY = 'rfti_staff_badge';
const API_URL_KEY = 'rfti_api_url';

export interface NfcStatus {
  supported: boolean;
  enabled: boolean;
  provisioned: boolean;
  badgeId?: string;
}

interface HceBridgeNative {
  setBadge(badgeId: string, secretB64: string, qrStepSeconds: number, serverTimeIso: string): Promise<boolean>;
  clearBadge(): Promise<boolean>;
  getStatus(): Promise<NfcStatus>;
}

interface StoredBadge {
  badgeId: string;
  secret: string;
  qrStepSeconds: number;
  serverOffsetMs: number;
}

const nativeBridge = NativeModules.HceBridge as HceBridgeNative | undefined;
let cachedBadge: { badgeId: string; secret: Uint8Array; qrStepSeconds: number; serverOffsetMs: number } | null = null;

export interface StoredSession {
  email: string;
  jwtToken: string;
}

export async function provisionHceBadge(email: string, jwtToken: string, badge: BadgeInfo): Promise<void> {
  const stored: StoredBadge = {
    badgeId: badge.hce.badgeId,
    secret: badge.hce.secret,
    qrStepSeconds: badge.hce.qrStepSeconds,
    serverOffsetMs: new Date(badge.serverTime).getTime() - Date.now()
  };
  await SecureStore.setItemAsync(BADGE_KEY, JSON.stringify(stored));
  await SecureStore.setItemAsync(SESSION_KEY, JSON.stringify({ email, jwtToken }));
  cachedBadge = null;
  if (nativeBridge) {
    await nativeBridge.setBadge(stored.badgeId, stored.secret, stored.qrStepSeconds, badge.serverTime);
  }
}

export async function loadSession(): Promise<StoredSession | null> {
  const raw = await SecureStore.getItemAsync(SESSION_KEY);
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Partial<StoredSession>;
    return parsed.email && parsed.jwtToken ? { email: parsed.email, jwtToken: parsed.jwtToken } : null;
  } catch {
    return null;
  }
}

export async function clearProvisionedBadge(): Promise<void> {
  cachedBadge = null;
  await SecureStore.deleteItemAsync(SESSION_KEY);
  await SecureStore.deleteItemAsync(BADGE_KEY);
  if (nativeBridge) {
    await nativeBridge.clearBadge();
  }
}

async function loadBadge() {
  if (cachedBadge) return cachedBadge;
  const raw = await SecureStore.getItemAsync(BADGE_KEY);
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as StoredBadge;
    cachedBadge = { ...parsed, secret: base64ToBytes(parsed.secret) };
    return cachedBadge;
  } catch {
    return null;
  }
}

export async function getDeviceNfcStatus(): Promise<NfcStatus> {
  if (nativeBridge) return nativeBridge.getStatus();
  const badge = await loadBadge();
  return { supported: false, enabled: false, provisioned: Boolean(badge), badgeId: badge?.badgeId };
}

export async function getRotatingQr(): Promise<{ value: string; secondsLeft: number } | null> {
  const badge = await loadBadge();
  if (!badge) return null;
  return currentRotatingQr(badge.secret, badge.badgeId, badge.qrStepSeconds, badge.serverOffsetMs);
}

export async function loadApiUrl(): Promise<string> {
  return (await SecureStore.getItemAsync(API_URL_KEY)) ?? DEFAULT_API_URL;
}

export async function saveApiUrl(url: string): Promise<void> {
  await SecureStore.setItemAsync(API_URL_KEY, url);
}

/** Kept across sign-outs: the server binds the staff account to this install (one phone per person). */
const INSTALL_ID_KEY = 'rfti_install_id';
let identityPromise: Promise<ClientIdentity> | null = null;

async function readOrCreateInstallId(): Promise<string> {
  const existing = await SecureStore.getItemAsync(INSTALL_ID_KEY);
  if (isInstallId(existing)) return existing;
  const created = createInstallId();
  await SecureStore.setItemAsync(INSTALL_ID_KEY, created);
  return created;
}

/** Install id + "Brand Model" for the X-Install-Id / X-Device-Name headers. */
export function getClientIdentity(): Promise<ClientIdentity> {
  if (!identityPromise) {
    identityPromise = readOrCreateInstallId()
      .then((installId) => ({
        installId,
        deviceName: buildDeviceName(Platform.constants as { Brand?: unknown; Manufacturer?: unknown; Model?: unknown })
      }))
      .catch((err: unknown) => {
        identityPromise = null;
        throw err;
      });
  }
  return identityPromise;
}
