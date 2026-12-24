import { requestRecordingPermissionsAsync, setAudioModeAsync, type AudioStreamBuffer } from 'expo-audio';
import { useEffect, useRef, useState } from 'react';

import { useMicStream } from '@/hooks/use-mic-stream';
import { encodeWav, loudness } from '@/lib/wav';

export const MAX_SECONDS = 10;
export const MIN_SECONDS = 3;

type Recorder = {
  isRecording: boolean;
  seconds: number;
  level: number;
  /** Resolves with false when microphone access is denied. */
  start: () => Promise<boolean>;
  /** Ends early and hands over what was recorded so far. */
  finish: () => void;
  cancel: () => void;
};

/** Records up to MAX_SECONDS from the microphone, then calls onDone with a WAV file. */
export function useCallRecorder(onDone: (wav: Uint8Array<ArrayBuffer>) => void): Recorder {
  const chunks = useRef<Uint8Array[]>([]);
  const format = useRef({ sampleRate: 48000, channels: 1 });
  const recorded = useRef(0);
  const active = useRef(false);
  const [isRecording, setIsRecording] = useState(false);
  const [seconds, setSeconds] = useState(0);
  const [level, setLevel] = useState(0);

  const { stream } = useMicStream({ sampleRate: 48000, channels: 1, encoding: 'int16', onBuffer });

  function onBuffer(buffer: AudioStreamBuffer) {
    if (!active.current) return;
    // Copied, because the native side may reuse the buffer.
    const data = buffer.data.slice(0);
    chunks.current.push(new Uint8Array(data));
    format.current = { sampleRate: buffer.sampleRate, channels: buffer.channels };
    recorded.current += data.byteLength / 2 / buffer.channels / buffer.sampleRate;
    setSeconds(recorded.current);
    setLevel(loudness(data));
    if (recorded.current >= MAX_SECONDS) finish();
  }

  function stop() {
    active.current = false;
    setIsRecording(false);
    setLevel(0);
    stream.stop();
    // Recording mode plays sound through the iPhone's earpiece, so leave it right away.
    setAudioModeAsync({ allowsRecording: false, playsInSilentMode: true }).catch(() => {});
  }

  async function start() {
    const { granted } = await requestRecordingPermissionsAsync();
    if (!granted) return false;
    await setAudioModeAsync({ allowsRecording: true, playsInSilentMode: true });
    chunks.current = [];
    recorded.current = 0;
    setSeconds(0);
    active.current = true;
    try {
      await stream.start();
    } catch (error) {
      active.current = false;
      throw error;
    }
    setIsRecording(true);
    return true;
  }

  function finish() {
    if (!active.current) return;
    stop();
    onDone(encodeWav(chunks.current, format.current.sampleRate, format.current.channels));
    chunks.current = [];
  }

  function cancel() {
    if (!active.current) return;
    stop();
    chunks.current = [];
  }

  useEffect(
    () => () => {
      active.current = false;
    },
    [],
  );

  return { isRecording, seconds, level, start, finish, cancel };
}
