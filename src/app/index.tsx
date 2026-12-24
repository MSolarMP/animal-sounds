import * as Haptics from 'expo-haptics';
import { router } from 'expo-router';
import { useRef, useState } from 'react';
import { Linking, Platform, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Button } from '@/components/button';
import { GroupPicker } from '@/components/group-picker';
import { ListenButton } from '@/components/listen-button';
import { ThemedText } from '@/components/themed-text';
import { MaxContentWidth, Spacing } from '@/constants/theme';
import { useAnimalTypes } from '@/hooks/use-animal-types';
import { MAX_SECONDS, MIN_SECONDS, useCallRecorder } from '@/hooks/use-call-recorder';
import { identify, wakeServer, type Coordinates } from '@/lib/api';
import { saveIdentification } from '@/lib/history';
import { getApproximateLocation } from '@/lib/location';
import type { AnimalGroup } from '@/lib/types';

type Problem = { message: string; needsSettings?: boolean };

function buzz() {
  if (Platform.OS !== 'web') Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
}

export default function ListenScreen() {
  const types = useAnimalTypes();
  const [starting, setStarting] = useState(false);
  const [identifying, setIdentifying] = useState(false);
  const [group, setGroup] = useState<AnimalGroup>('any');
  const [problem, setProblem] = useState<Problem | null>(null);
  const location = useRef<Promise<Coordinates | null>>(Promise.resolve(null));
  const recorder = useCallRecorder(handleRecording);

  async function handleRecording(wav: Uint8Array<ArrayBuffer>) {
    buzz();
    setIdentifying(true);
    try {
      const result = await identify(wav, await location.current);
      await saveIdentification(result, wav, group);
      router.push({ pathname: '/result/[id]', params: { id: result.id } });
    } catch (error) {
      setProblem({ message: error instanceof Error ? error.message : 'Something went wrong. Try again.' });
    } finally {
      setIdentifying(false);
    }
  }

  async function startListening() {
    setProblem(null);
    setStarting(true);
    try {
      if (await recorder.start()) {
        buzz();
        wakeServer();
        location.current = getApproximateLocation();
      } else {
        setProblem({ message: 'Allow microphone access so the app can hear animals.', needsSettings: Platform.OS !== 'web' });
      }
    } catch (error) {
      console.warn('Microphone failed to start', error);
      setProblem({ message: "The microphone couldn't be started. Close other apps that use it and try again." });
    } finally {
      setStarting(false);
    }
  }

  const phase = identifying ? 'identifying' : recorder.isRecording ? 'recording' : 'idle';
  const canFinish = recorder.seconds >= MIN_SECONDS;
  const hint = {
    idle: 'If you know what kind of animal it is, choose it above for a better match.',
    recording: canFinish ? 'Tap to identify now, or keep listening.' : 'Listening. Hold still and stay quiet.',
    identifying: 'Finding the animal…',
  }[phase];

  return (
    <SafeAreaView style={styles.screen}>
      <View style={styles.top}>
        <Button label="Heard before" variant="plain" onPress={() => router.push('/history')} />
      </View>
      <View style={styles.center}>
        <ThemedText type="title" style={styles.text}>
          What’s that sound?
        </ThemedText>
        <ListenButton
          phase={phase}
          level={recorder.level}
          secondsLeft={Math.max(0, Math.ceil(MAX_SECONDS - recorder.seconds))}
          disabled={starting || identifying || (recorder.isRecording && !canFinish)}
          onPress={recorder.isRecording ? recorder.finish : startListening}
        />
        <GroupPicker value={group} onChange={setGroup} types={types} disabled={phase !== 'idle'} />
        <View style={styles.message} accessibilityLiveRegion="polite">
          <ThemedText color={problem ? 'warning' : 'textSecondary'} style={styles.text}>
            {problem?.message ?? hint}
          </ThemedText>
          {problem?.needsSettings && <Button label="Open settings" variant="plain" onPress={() => Linking.openSettings()} />}
          {recorder.isRecording && <Button label="Cancel" variant="plain" onPress={recorder.cancel} />}
        </View>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, paddingHorizontal: Spacing.four },
  top: { alignItems: 'flex-end' },
  center: {
    flex: 1,
    width: '100%',
    maxWidth: MaxContentWidth,
    alignSelf: 'center',
    alignItems: 'center',
    justifyContent: 'center',
    gap: Spacing.three,
  },
  text: { textAlign: 'center' },
  // A fixed height keeps the button still when the text changes.
  message: { minHeight: 128, maxWidth: 340, alignItems: 'center', gap: Spacing.one },
});
