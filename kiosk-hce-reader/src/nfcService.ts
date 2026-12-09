import NfcManager, { NfcEvents, NfcTech } from 'react-native-nfc-manager';
import { parseIsoDepBadgeResponse, SELECT_RFTI_AID_APDU } from './apduProtocol';

export interface DiscoveredNfcTag {
  id?: string;
  techTypes?: string[];
}

export interface ResolvedTagCredential {
  credential: string;
  source: 'HCE_ISODEP' | 'PHYSICAL_UID';
}

export type IsoDepTransceiver = (apdu: number[]) => Promise<number[]>;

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
    // Ignore if platform does not support direct settings intent
  }
}

/**
 * Resolves either an HCE badge token via ISO-DEP SELECT AID or falls back to physical tag UID.
 */
export async function resolveTagCredential(
  tag: DiscoveredNfcTag,
  transceiveIsoDep: IsoDepTransceiver
): Promise<ResolvedTagCredential | null> {
  const supportsIsoDep =
    !tag.techTypes || tag.techTypes.some((t) => t.toLowerCase().includes('isodep'));

  if (supportsIsoDep) {
    try {
      const response = await transceiveIsoDep(SELECT_RFTI_AID_APDU);
      const parsed = parseIsoDepBadgeResponse(response);
      if (parsed.ok) {
        return { credential: parsed.cardToken, source: 'HCE_ISODEP' };
      }
    } catch {
      // Fall back to physical tag UID below
    }
  }

  if (tag.id && tag.id.trim().length > 0) {
    return { credential: tag.id.trim(), source: 'PHYSICAL_UID' };
  }

  return null;
}

/**
 * Registers foreground silent NFC reader mode supporting both ISO-DEP (Android HCE)
 * and NFC-A physical tags (FLAG_READER_NFC_A = 0x1 | FLAG_READER_SKIP_NDEF_CHECK = 0x80).
 */
export async function startNfcTagListener(
  onCredential: (credential: string, source: ResolvedTagCredential['source']) => void
): Promise<() => void> {
  NfcManager.setEventListener(NfcEvents.DiscoverTag, async (tag: DiscoveredNfcTag) => {
    const resolved = await resolveTagCredential(tag, async (apdu) => {
      await NfcManager.requestTechnology(NfcTech.IsoDep);
      try {
        return await NfcManager.isoDepHandler.transceive(apdu);
      } finally {
        await NfcManager.cancelTechnologyRequest().catch(() => {});
      }
    });

    if (resolved) {
      onCredential(resolved.credential, resolved.source);
    }
  });

  await NfcManager.registerTagEvent({
    isReaderModeEnabled: true,
    readerModeFlags: 0x1 | 0x80
  });

  return () => {
    NfcManager.setEventListener(NfcEvents.DiscoverTag, null);
    void NfcManager.unregisterTagEvent().catch(() => {});
  };
}
