import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { FlatList, Pressable, StyleSheet, View } from 'react-native';

import { Button } from '@/components/button';
import { ThemedText } from '@/components/themed-text';
import { MaxContentWidth, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { getHistory, removeIdentification } from '@/lib/history';
import type { SavedIdentification } from '@/lib/types';

const formatDate = (timestamp: number) =>
  new Date(timestamp).toLocaleString(undefined, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

export default function HistoryScreen() {
  const theme = useTheme();
  const [items, setItems] = useState<SavedIdentification[] | null>(null);

  useFocusEffect(
    useCallback(() => {
      getHistory().then(setItems, () => setItems([]));
    }, []),
  );

  if (!items) return null;

  return (
    <FlatList
      data={items}
      keyExtractor={(item) => item.id}
      contentInsetAdjustmentBehavior="automatic"
      contentContainerStyle={styles.content}
      ListEmptyComponent={
        <View style={styles.empty}>
          <ThemedText color="textSecondary" style={styles.centered}>
            Animals you identify will show up here.
          </ThemedText>
          <Button label="Start listening" onPress={() => router.dismissTo('/')} />
        </View>
      }
      renderItem={({ item }) => {
        const result = item.results[item.group];
        const name = result?.matches[0]?.commonName ?? 'No animal recognised';
        return (
          <View style={[styles.row, { backgroundColor: theme.card, borderColor: theme.border }]}>
            <Pressable
              accessibilityRole="button"
              onPress={() => router.push({ pathname: '/result/[id]', params: { id: item.id } })}
              style={({ pressed }) => [styles.details, { opacity: pressed ? 0.7 : 1 }]}>
              <ThemedText type="label">{name}</ThemedText>
              <ThemedText type="small" color="textSecondary">
                {formatDate(item.createdAt)}
                {result?.confidence === 'possible' ? ', not sure' : ''}
              </ThemedText>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`Remove ${name}`}
              onPress={() => removeIdentification(item.id).then(setItems)}
              style={styles.remove}>
              <ThemedText type="small" color="textSecondary">
                Remove
              </ThemedText>
            </Pressable>
          </View>
        );
      }}
    />
  );
}

const styles = StyleSheet.create({
  content: {
    flexGrow: 1,
    width: '100%',
    maxWidth: MaxContentWidth,
    alignSelf: 'center',
    padding: Spacing.three,
    gap: Spacing.one,
  },
  empty: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: Spacing.three },
  centered: { textAlign: 'center' },
  row: { flexDirection: 'row', borderWidth: 1, borderRadius: 16 },
  details: { flex: 1, padding: Spacing.three },
  remove: { minWidth: 48, justifyContent: 'center', paddingHorizontal: Spacing.three },
});
