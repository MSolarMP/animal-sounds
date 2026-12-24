import * as Location from 'expo-location';

import type { Coordinates } from '@/lib/api';

const MAX_WAIT_MS = 6000;

/** About 1 km: plenty for "which species live here", without sending an exact position. */
const round = (degrees: number) => Math.round(degrees * 100) / 100;

/** The approximate position, or null when it is denied, unavailable or slow. */
export async function getApproximateLocation(): Promise<Coordinates | null> {
  try {
    const { granted } = await Location.requestForegroundPermissionsAsync();
    if (!granted) return null;
    const timeout = new Promise<null>((resolve) => setTimeout(() => resolve(null), MAX_WAIT_MS));
    const position =
      (await Location.getLastKnownPositionAsync({ maxAge: 60 * 60 * 1000 })) ??
      (await Promise.race([
        Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Low }),
        timeout,
      ]));
    if (!position) return null;
    return { latitude: round(position.coords.latitude), longitude: round(position.coords.longitude) };
  } catch {
    return null;
  }
}
