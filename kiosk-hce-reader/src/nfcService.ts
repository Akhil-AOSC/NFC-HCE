import NfcManager, { NfcEvents, NfcTech } from 'react-native-nfc-manager';
import {
  buildAuthApdu,
  buildNonce,
  bytesToHex,
  parseAuthResponse,
  parseSelectResponse,
  SELECT_RFTI_AID_APDU
} from './apduProtocol';

export interface DiscoveredNfcTag {
  id?: string;
  techTypes?: string[];
}

/** What a tap produced: a phone badge with a fresh challenge-response proof, or a plastic card UID. */
export type ResolvedTagCredential =
  | { source: 'HCE_ISODEP'; badgeId: string; nonceHex: string; macHex: string }
  | { source: 'PHYSICAL_UID'; credential: string };

export type IsoDepTransceiver = (apdu: number[]) => Promise<number[]>;
export type RandomBytes = (length: number) => Uint8Array;

/** Uses the platform CSPRNG (on React Native install react-native-get-random-values). */
export const secureRandomBytes: RandomBytes = (length) => {
  const c = (globalThis as { crypto?: { getRandomValues?: (a: Uint8Array) => Uint8Array } }).crypto;
  if (!c?.getRandomValues) {
    throw new Error('No secure random source: import "react-native-get-random-values" at app start');
  }
  return c.getRandomValues(new Uint8Array(length));
};

export async function initNfcReader(): Promise<boolean> {
  try {
    const supported = await NfcManager.isSupported();
    if (!supported) return false;
    await NfcManager.start();
    return true;
  } catch {
    return false;
  }
}

export async function isNfcEnabled(): Promise<boolean> {
  try {
    return await NfcManager.isEnabled();
  } catch {
    return false;
  }
}

export async function openNfcSettings(): Promise<void> {
  try {
    await NfcManager.goToNfcSetting();
  } catch {
    // Platform has no direct settings intent
  }
}

/**
 * Phone badge: SELECT AID -> badge id, then AUTH with a fresh nonce -> HMAC proof.
 * Anything else that is not an RDFI phone badge falls back to the tag UID (plastic cards).
 * A phone that answers SELECT but fails AUTH is NOT accepted by UID (phone UIDs are random).
 */
export async function resolveTagCredential(
  tag: DiscoveredNfcTag,
  transceiveIsoDep: IsoDepTransceiver,
  randomBytes: RandomBytes = secureRandomBytes,
  nowMs: () => number = Date.now
): Promise<ResolvedTagCredential | null> {
  const supportsIsoDep = !tag.techTypes || tag.techTypes.some((t) => t.toLowerCase().includes('isodep'));

  if (supportsIsoDep) {
    let selected: ReturnType<typeof parseSelectResponse> | null = null;
    try {
      selected = parseSelectResponse(await transceiveIsoDep([...SELECT_RFTI_AID_APDU]));
    } catch {
      selected = null;
    }
    if (selected?.ok) {
      try {
        const nonce = buildNonce(nowMs(), randomBytes(8));
        const auth = parseAuthResponse(await transceiveIsoDep(buildAuthApdu(nonce)));
        if (!auth.ok) return null;
        return { source: 'HCE_ISODEP', badgeId: selected.badgeId, nonceHex: bytesToHex(nonce), macHex: auth.macHex };
      } catch {
        return null; // Phone moved away mid-exchange: ask the user to tap again.
      }
    }
  }

  if (tag.id && tag.id.trim().length > 0) {
    return { source: 'PHYSICAL_UID', credential: tag.id.trim() };
  }
  return null;
}

/** Request body for POST /api/kiosk/scan on the Staff-Management-System backend. */
export function toScanRequest(resolved: ResolvedTagCredential, scannedAt: Date = new Date()): Record<string, string> {
  if (resolved.source === 'HCE_ISODEP') {
    return {
      card_token: resolved.badgeId,
      input_type: 'HCE',
      hce_nonce: resolved.nonceHex,
      hce_mac: resolved.macHex,
      scanned_at: scannedAt.toISOString()
    };
  }
  return { card_token: resolved.credential, input_type: 'NFC', scanned_at: scannedAt.toISOString() };
}

export async function postKioskScan(
  baseUrl: string,
  device: { deviceId: string; deviceToken: string },
  body: Record<string, string>
): Promise<unknown> {
  const res = await fetch(`${baseUrl.replace(/\/+$/, '')}/api/kiosk/scan`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-Device-Id': device.deviceId,
      'X-Device-Token': device.deviceToken
    },
    body: JSON.stringify(body)
  });
  return res.json().catch(() => ({ allow_entry: false, reason: `HTTP_${res.status}` }));
}

/**
 * Foreground reader mode for ISO-DEP (phones) and NFC-A (plastic cards):
 * FLAG_READER_NFC_A (0x1) | FLAG_READER_SKIP_NDEF_CHECK (0x80).
 */
export async function startNfcTagListener(onCredential: (resolved: ResolvedTagCredential) => void): Promise<() => void> {
  NfcManager.setEventListener(NfcEvents.DiscoverTag, async (tag: DiscoveredNfcTag) => {
    let techRequested = false;
    const resolved = await resolveTagCredential(tag, async (apdu) => {
      if (!techRequested) {
        await NfcManager.requestTechnology(NfcTech.IsoDep);
        techRequested = true;
      }
      return NfcManager.isoDepHandler.transceive(apdu);
    }).finally(async () => {
      if (techRequested) await NfcManager.cancelTechnologyRequest().catch(() => {});
    });
    if (resolved) onCredential(resolved);
  });

  await NfcManager.registerTagEvent({ isReaderModeEnabled: true, readerModeFlags: 0x1 | 0x80 });

  return () => {
    NfcManager.setEventListener(NfcEvents.DiscoverTag, null);
    void NfcManager.unregisterTagEvent().catch(() => {});
  };
}
