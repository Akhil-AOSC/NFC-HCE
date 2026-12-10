import { NativeModules, PermissionsAndroid, Platform } from 'react-native';

/**
 * One-off location fix for door-QR scans (geofence check). Backed by the tiny StaffLocation Kotlin
 * module (Android LocationManager, no Google Play services dependency). The app never tracks location:
 * it is read only at the moment a door code is scanned.
 */

export interface LocationFix {
  latitude: number;
  longitude: number;
  accuracyM: number | null;
}

interface StaffLocationNative {
  getCurrentPosition(timeoutMs: number): Promise<{ latitude: number; longitude: number; accuracy: number }>;
}

const nativeLocation: StaffLocationNative | undefined = NativeModules.StaffLocation;

export async function hasLocationPermission(): Promise<boolean> {
  if (Platform.OS !== 'android') return false;
  const fine = await PermissionsAndroid.check(PermissionsAndroid.PERMISSIONS.ACCESS_FINE_LOCATION);
  if (fine) return true;
  return PermissionsAndroid.check(PermissionsAndroid.PERMISSIONS.ACCESS_COARSE_LOCATION);
}

/** Asks for location with an explanation. Returns true when at least approximate location is allowed. */
export async function requestLocationPermission(): Promise<boolean> {
  if (Platform.OS !== 'android') return false;
  if (await hasLocationPermission()) return true;
  const result = await PermissionsAndroid.requestMultiple([
    PermissionsAndroid.PERMISSIONS.ACCESS_FINE_LOCATION,
    PermissionsAndroid.PERMISSIONS.ACCESS_COARSE_LOCATION
  ]);
  return (
    result[PermissionsAndroid.PERMISSIONS.ACCESS_FINE_LOCATION] === PermissionsAndroid.RESULTS.GRANTED ||
    result[PermissionsAndroid.PERMISSIONS.ACCESS_COARSE_LOCATION] === PermissionsAndroid.RESULTS.GRANTED
  );
}

/** Best-effort fix; null when permission is missing, location is off, or no fix arrives in time. */
export async function getDoorScanLocation(timeoutMs = 8000): Promise<LocationFix | null> {
  if (!nativeLocation) return null;
  if (!(await hasLocationPermission())) return null;
  try {
    const fix = await nativeLocation.getCurrentPosition(timeoutMs);
    if (!Number.isFinite(fix.latitude) || !Number.isFinite(fix.longitude)) return null;
    return {
      latitude: fix.latitude,
      longitude: fix.longitude,
      accuracyM: Number.isFinite(fix.accuracy) && fix.accuracy > 0 ? Math.round(fix.accuracy) : null
    };
  } catch {
    return null;
  }
}
