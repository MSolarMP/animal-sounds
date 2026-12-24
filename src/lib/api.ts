import Constants from 'expo-constants';
import { fetch } from 'expo/fetch';
import { Platform } from 'react-native';

import type { AnimalType, IdentifyResponse, SpeciesInfo } from '@/lib/types';

const SERVER_PORT = 8000;

/**
 * EXPO_PUBLIC_API_URL wins when set, as in builds for phones. The published website shares
 * its address with the server. During development the server runs on the computer that serves the app.
 */
function serverUrl(): string {
  const configured = process.env.EXPO_PUBLIC_API_URL;
  if (configured) return configured.replace(/\/+$/, '');
  if (Platform.OS === 'web' && !__DEV__) return window.location.origin;
  const host = Constants.expoConfig?.hostUri?.split(':')[0] ?? 'localhost';
  return `http://${host}:${SERVER_PORT}`;
}

export const API_URL = serverUrl();

const UNREACHABLE = !__DEV__ || process.env.EXPO_PUBLIC_API_URL
  ? 'No connection. Check your internet and try again.'
  : `Can't reach the recognition server at ${API_URL}. Check that it's running and that your phone is on the same Wi-Fi.`;

export class ApiError extends Error {}

async function request<T>(path: string, timeoutMs: number, init: Parameters<typeof fetch>[1] = {}): Promise<T> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    let response;
    try {
      response = await fetch(`${API_URL}${path}`, { ...init, signal: controller.signal });
    } catch {
      throw new ApiError(UNREACHABLE);
    }
    if (!response.ok) {
      const body = await response.json().catch(() => null);
      throw new ApiError(typeof body?.detail === 'string' ? body.detail : `The server had a problem (${response.status}).`);
    }
    return (await response.json()) as T;
  } finally {
    clearTimeout(timer);
  }
}

export type Coordinates = { latitude: number; longitude: number };

export function identify(wav: Uint8Array<ArrayBuffer>, coordinates: Coordinates | null): Promise<IdentifyResponse> {
  const query = coordinates ? `?lat=${coordinates.latitude}&lon=${coordinates.longitude}` : '';
  return request(`/v1/identify${query}`, 60_000, {
    method: 'POST',
    headers: { 'Content-Type': 'audio/wav' },
    body: wav,
  });
}

export function getSpecies(scientificName: string): Promise<SpeciesInfo> {
  return request(`/v1/species/${encodeURIComponent(scientificName)}`, 20_000);
}

export function getAnimalTypes(): Promise<AnimalType[]> {
  return request('/v1/animal-types', 20_000);
}

/** A hosted server sleeps when idle. Waking it while the user records hides most of the wait. */
export function wakeServer(): void {
  request('/v1/ready', 60_000).catch(() => {});
}
