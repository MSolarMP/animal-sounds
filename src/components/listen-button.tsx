import { useEffect } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withTiming, type SharedValue } from 'react-native-reanimated';

import { ThemedText } from '@/components/themed-text';
import { useTheme } from '@/hooks/use-theme';

const SIZE = 184;
const RINGS = [1.7, 1.42, 1.2];

type Props = {
  phase: 'idle' | 'recording' | 'identifying';
  level: number;
  secondsLeft: number;
  disabled: boolean;
  onPress: () => void;
};

/** The rings grow with how loud the surroundings are, so it's clear the app hears something. */
export function ListenButton({ phase, level, secondsLeft, disabled, onPress }: Props) {
  const theme = useTheme();
  const loudness = useSharedValue(0);

  useEffect(() => {
    loudness.set(withTiming(phase === 'recording' ? 0.15 + level * 0.85 : 0, { duration: 120 }));
  }, [level, loudness, phase]);

  const label = { idle: 'Start listening', recording: 'Identify now', identifying: 'Identifying' }[phase];

  return (
    <View style={styles.area}>
      {RINGS.map((scale, i) => (
        <Ring key={scale} loudness={loudness} maxScale={scale} opacity={0.18 + i * 0.14} color={theme.ring} />
      ))}
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={label}
        accessibilityState={{ busy: phase === 'identifying', disabled }}
        disabled={disabled}
        onPress={onPress}
        style={({ pressed }) => [
          styles.button,
          { backgroundColor: theme.accent, transform: [{ scale: pressed ? 0.96 : 1 }] },
        ]}>
        {phase === 'identifying' ? (
          <ActivityIndicator size="large" color={theme.onAccent} />
        ) : (
          <ThemedText type={phase === 'recording' ? 'title' : 'heading'} color="onAccent" style={styles.text}>
            {phase === 'recording' ? secondsLeft : 'Listen'}
          </ThemedText>
        )}
      </Pressable>
    </View>
  );
}

type RingProps = { loudness: SharedValue<number>; maxScale: number; opacity: number; color: string };

function Ring({ loudness, maxScale, opacity, color }: RingProps) {
  const style = useAnimatedStyle(() => ({ transform: [{ scale: 1 + (maxScale - 1) * loudness.get() }] }));
  return <Animated.View style={[styles.ring, { backgroundColor: color, opacity }, style]} />;
}

const styles = StyleSheet.create({
  area: { width: SIZE * 1.75, height: SIZE * 1.75, alignItems: 'center', justifyContent: 'center' },
  ring: { position: 'absolute', width: SIZE, height: SIZE, borderRadius: SIZE / 2, pointerEvents: 'none' },
  button: { width: SIZE, height: SIZE, borderRadius: SIZE / 2, alignItems: 'center', justifyContent: 'center' },
  text: { fontVariant: ['tabular-nums'] },
});
