import type { AudioStreamOptions } from 'expo-audio';
import { useEffect, useRef, useState } from 'react';

const WORKLET = `registerProcessor('mic', class extends AudioWorkletProcessor {
  constructor() { super(); this.block = new Int16Array(4096); this.filled = 0; }
  process([[samples]]) {
    if (!samples) return true;
    for (const sample of samples) {
      this.block[this.filled++] = Math.max(-1, Math.min(1, sample)) * 32767;
      if (this.filled === this.block.length) { this.port.postMessage(this.block.slice().buffer); this.filled = 0; }
    }
    return true;
  }
})`;

/** expo-audio 58 has no microphone stream on web, so this offers the part the app uses. */
export function useMicStream({ onBuffer }: AudioStreamOptions) {
  const latestOnBuffer = useRef(onBuffer);
  useEffect(() => {
    latestOnBuffer.current = onBuffer;
  });

  const [stream] = useState(() => {
    let release = () => {};
    return {
      async start() {
        const microphone = await navigator.mediaDevices.getUserMedia({
          // These are made for speech and would filter out animal calls.
          audio: { channelCount: 1, echoCancellation: false, noiseSuppression: false, autoGainControl: false },
        });
        const context = new AudioContext({ sampleRate: 48000 });
        release = () => {
          microphone.getTracks().forEach((track) => track.stop());
          context.close();
        };
        const url = URL.createObjectURL(new Blob([WORKLET], { type: 'text/javascript' }));
        await context.audioWorklet.addModule(url);
        URL.revokeObjectURL(url);
        const node = new AudioWorkletNode(context, 'mic');
        node.port.onmessage = ({ data }: MessageEvent<ArrayBuffer>) =>
          latestOnBuffer.current?.({ data, sampleRate: context.sampleRate, channels: 1, timestamp: context.currentTime });
        context.createMediaStreamSource(microphone).connect(node);
      },
      stop() {
        release();
        release = () => {};
      },
    };
  });

  useEffect(() => () => stream.stop(), [stream]);

  return { stream };
}
