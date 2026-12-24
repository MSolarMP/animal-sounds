import AsyncStorage from '@react-native-async-storage/async-storage';

import { deleteClips, saveClip } from '@/lib/clips';
import type { AnimalGroup, GroupResult, IdentifyResponse, SavedIdentification } from '@/lib/types';

const KEY = 'identifications';
const MAX_ITEMS = 200;

/** Results saved before animal types existed had a single ranking. */
type OldIdentification = Omit<SavedIdentification, 'results' | 'group'> & {
  confidence: GroupResult['confidence'];
  matches: GroupResult['matches'];
};

function upgrade(item: SavedIdentification | OldIdentification): SavedIdentification {
  if ('results' in item) return item;
  const { confidence, matches, ...rest } = item;
  return {
    ...rest,
    group: 'any',
    results: { any: { confidence, matches } },
  };
}

export const recordingName = (id: string) => `${id}.wav`;
export const callName = (id: string, call: string) => `${id}-${call}.mp3`;

const decodeBase64 = (text: string) => Uint8Array.from(atob(text), (character) => character.charCodeAt(0));

async function forgetClips(items: SavedIdentification[]): Promise<void> {
  const names = items.flatMap(({ id, results }) => {
    const calls = Object.values(results).flatMap((result) => result?.matches.map(({ call }) => call) ?? []);
    return [recordingName(id), ...[...new Set(calls)].flatMap((call) => (call ? callName(id, call) : []))];
  });
  await deleteClips(names).catch(() => {});
}

const write = (items: SavedIdentification[]) => AsyncStorage.setItem(KEY, JSON.stringify(items));

export async function getHistory(): Promise<SavedIdentification[]> {
  const stored = await AsyncStorage.getItem(KEY);
  return stored ? JSON.parse(stored).map(upgrade) : [];
}

export async function getIdentification(id: string): Promise<SavedIdentification | null> {
  return (await getHistory()).find((item) => item.id === id) ?? null;
}

export async function saveIdentification(
  { calls, ...result }: IdentifyResponse,
  recording: Uint8Array<ArrayBuffer>,
  group: AnimalGroup,
): Promise<void> {
  try {
    await saveClip(recordingName(result.id), recording);
    for (const [call, mp3] of Object.entries(calls)) await saveClip(callName(result.id, call), decodeBase64(mp3));
  } catch (error) {
    // Such as a full phone. The animal still matters more than its sound.
    console.warn('The recording was not saved', error);
  }
  const items = [{ ...result, group, createdAt: Date.now() }, ...(await getHistory())];
  await write(items.slice(0, MAX_ITEMS));
  await forgetClips(items.slice(MAX_ITEMS));
}

export async function setIdentificationGroup(id: string, group: AnimalGroup): Promise<void> {
  await write((await getHistory()).map((item) => (item.id === id ? { ...item, group } : item)));
}

export async function removeIdentification(id: string): Promise<SavedIdentification[]> {
  const items = await getHistory();
  const next = items.filter((item) => item.id !== id);
  const removed = items.filter((item) => item.id === id);
  await write(next);
  await forgetClips(removed);
  return next;
}
