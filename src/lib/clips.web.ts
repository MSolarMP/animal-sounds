/** The browser's version of clips.ts. Its cache holds far more than local storage. */
const open = () => caches.open('clips');
const key = (name: string) => `/clips/${name}`;

export async function saveClip(name: string, data: Uint8Array<ArrayBuffer>): Promise<void> {
  const type = name.endsWith('.mp3') ? 'audio/mpeg' : 'audio/wav';
  await (await open()).put(key(name), new Response(data, { headers: { 'Content-Type': type } }));
}

export async function getClipUri(name: string): Promise<string | null> {
  const clip = await (await open()).match(key(name));
  return clip ? URL.createObjectURL(await clip.blob()) : null;
}

export async function deleteClips(names: string[]): Promise<void> {
  const cache = await open();
  await Promise.all(names.map((name) => cache.delete(key(name))));
}
