import { Directory, File, Paths } from 'expo-file-system';

/** Recordings stay on the phone: the server doesn't keep them. */
const folder = () => new Directory(Paths.document, 'clips');

export async function saveClip(name: string, data: Uint8Array<ArrayBuffer>): Promise<void> {
  folder().create({ intermediates: true, idempotent: true });
  await new File(folder(), name).write(data);
}

/** The address to play a clip from, or null when it isn't on this phone. Don't store it: it can change with an app update. */
export async function getClipUri(name: string): Promise<string | null> {
  const file = new File(folder(), name);
  return file.exists ? file.uri : null;
}

export async function deleteClips(names: string[]): Promise<void> {
  for (const name of names) {
    const file = new File(folder(), name);
    if (file.exists) await file.delete();
  }
}
