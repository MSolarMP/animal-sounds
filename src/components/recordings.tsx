import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { ClipPlayer } from '@/components/clip-player';
import { ThemedText } from '@/components/themed-text';
import { Spacing } from '@/constants/theme';
import { getClipUri } from '@/lib/clips';

function useClipUri(name: string | null): string | null {
  const [clip, setClip] = useState<{ name: string; uri: string | null } | null>(null);

  useEffect(() => {
    if (!name) return;
    let current = true;
    getClipUri(name).then(
      (uri) => current && setClip({ name, uri }),
      () => {},
    );
    return () => {
      current = false;
    };
  }, [name]);

  return clip?.name === name ? clip?.uri ?? null : null;
}

type Props = { recording: string; call: string | null };

/** Plays what was heard, when it is still on this device. */
export function Recordings({ recording, call }: Props) {
  const recordingUri = useClipUri(recording);
  const callUri = useClipUri(call);
  if (!recordingUri && !callUri) return null;

  return (
    <View style={styles.section}>
      <ThemedText type="heading">What you heard</ThemedText>
      <View style={styles.players}>
        {callUri && <ClipPlayer key={callUri} url={callUri} label="Play the call" />}
        {recordingUri && <ClipPlayer url={recordingUri} label="Full recording" variant="plain" />}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  section: { gap: Spacing.two },
  players: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two },
});
