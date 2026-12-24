import { Pressable, StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import type { AnimalGroup, AnimalType } from '@/lib/types';

type Props = {
  value: AnimalGroup;
  onChange: (group: AnimalGroup) => void;
  types: AnimalType[];
  disabled?: boolean;
};

export function GroupPicker({ value, onChange, types, disabled = false }: Props) {
  const theme = useTheme();
  return (
    <View accessibilityRole="radiogroup" style={[styles.row, { opacity: disabled ? 0.4 : 1 }]}>
      {types.map(({ id: group, label }) => {
        const selected = group === value;
        return (
          <Pressable
            key={group}
            accessibilityRole="radio"
            accessibilityState={{ checked: selected, disabled }}
            disabled={disabled}
            onPress={() => onChange(group)}
            hitSlop={{ top: 4, bottom: 4 }}
            style={({ pressed }) => [
              styles.chip,
              {
                backgroundColor: selected ? theme.accent : theme.card,
                borderColor: selected ? theme.accent : theme.border,
                opacity: pressed ? 0.7 : 1,
              },
            ]}>
            <ThemedText type="small" color={selected ? 'onAccent' : 'text'}>
              {label}
            </ThemedText>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: Spacing.one },
  chip: { minHeight: 40, justifyContent: 'center', borderWidth: 1, borderRadius: 20, paddingHorizontal: Spacing.three },
});
