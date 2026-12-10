import { NativeModules, Platform } from 'react-native';
import * as Keychain from 'react-native-keychain';
import { DEFAULT_API_URL, type BadgeInfo, type ClientIdentity } from './apiClient';
import { buildDeviceName, createInstallId, isInstallId } from './clientIdentity';

const SESSION_SERVICE = 'com.rftihce.session';
const SETTINGS_SERVICE = 'com.rftihce.settings';
/** Kept across sign-outs: the server binds the staff account to this install (one phone per person). */
const INSTALL_SERVICE = 'com.rftihce.install';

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
  getRotatingQr(): Promise<{ value: string; secondsLeft: number }>;
}

const nativeBridge: HceBridgeNative | undefined = NativeModules.HceBridge;

export interface StoredSession {
  email: string;
  jwtToken: string;
}

/**
 * Hands the badge to the native HCE service (Android Keystore-encrypted storage) and keeps the
 * sign-in session in the keychain. The badge secret never goes to JS storage.
 */
export async function provisionHceBadge(email: string, jwtToken: string, badge: BadgeInfo): Promise<void> {
  if (!nativeBridge) {
    throw new Error('This build has no HCE module. Install the Tapstead Badge APK.');
  }
  await nativeBridge.setBadge(badge.hce.badgeId, badge.hce.secret, badge.hce.qrStepSeconds, badge.serverTime);
  await Keychain.setGenericPassword(email, JSON.stringify({ jwtToken }), { service: SESSION_SERVICE });
}

export async function loadSession(): Promise<StoredSession | null> {
  const creds = await Keychain.getGenericPassword({ service: SESSION_SERVICE });
  if (!creds) return null;
  try {
    const parsed = JSON.parse(creds.password) as { jwtToken?: string };
    return parsed.jwtToken ? { email: creds.username, jwtToken: parsed.jwtToken } : null;
  } catch {
    return null;
  }
}

/** Removes the session and the badge, so the phone stops answering kiosk taps. */
export async function clearProvisionedBadge(): Promise<void> {
  await Keychain.resetGenericPassword({ service: SESSION_SERVICE });
  if (nativeBridge) {
    await nativeBridge.clearBadge();
  }
}

export async function getDeviceNfcStatus(): Promise<NfcStatus> {
  if (!nativeBridge) {
    return { supported: false, enabled: false, provisioned: false };
  }
  return nativeBridge.getStatus();
}

export async function getRotatingQr(): Promise<{ value: string; secondsLeft: number } | null> {
  if (!nativeBridge) return null;
  try {
    return await nativeBridge.getRotatingQr();
  } catch {
    return null;
  }
}

export async function loadApiUrl(): Promise<string> {
  const creds = await Keychain.getGenericPassword({ service: SETTINGS_SERVICE });
  return creds ? creds.password : DEFAULT_API_URL;
}

export async function saveApiUrl(url: string): Promise<void> {
  await Keychain.setGenericPassword('apiUrl', url, { service: SETTINGS_SERVICE });
}

let identityPromise: Promise<ClientIdentity> | null = null;

async function readOrCreateInstallId(): Promise<string> {
  const creds = await Keychain.getGenericPassword({ service: INSTALL_SERVICE });
  if (creds && isInstallId(creds.password)) return creds.password;
  const created = createInstallId();
  await Keychain.setGenericPassword('installId', created, { service: INSTALL_SERVICE });
  return created;
}

/** Install id (generated once, stored in the keychain) + "Brand Model" for the X-Install-Id / X-Device-Name headers. */
export function getClientIdentity(): Promise<ClientIdentity> {
  if (!identityPromise) {
    identityPromise = readOrCreateInstallId()
      .then((installId) => ({
        installId,
        deviceName: buildDeviceName(Platform.constants as { Brand?: unknown; Manufacturer?: unknown; Model?: unknown })
      }))
      .catch((err: unknown) => {
        identityPromise = null; // retry on the next request
        throw err;
      });
  }
  return identityPromise;
}
