import { Image } from 'expo-image';
import { router, useLocalSearchParams } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, View } from 'react-native';

import { Button } from '@/components/button';
import { GroupPicker } from '@/components/group-picker';
import { Recordings } from '@/components/recordings';
import { ThemedText } from '@/components/themed-text';
import { MaxContentWidth, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { useAnimalTypes } from '@/hooks/use-animal-types';
import { getSpecies } from '@/lib/api';
import { callName, getIdentification, recordingName, setIdentificationGroup } from '@/lib/history';
import type { AnimalGroup, Match, SavedIdentification, SpeciesInfo } from '@/lib/types';

const CONFIDENCE = {
  strong: 'Strong match',
  likely: 'Likely match',
  possible: 'Not sure, but it could be',
  none: '',
};

export default function ResultScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const [result, setResult] = useState<SavedIdentification | null>();
  const [selected, setSelected] = useState(0);
  const types = useAnimalTypes();

  useEffect(() => {
    getIdentification(id).then(setResult, () => setResult(null));
  }, [id]);

  function changeGroup(group: AnimalGroup) {
    setSelected(0);
    setResult((current) => current && { ...current, group });
    // Kept, so that "Heard before" shows the corrected animal.
    setIdentificationGroup(id, group).catch(() => {});
  }

  if (result === undefined) return <ActivityIndicator style={styles.loading} />;
  if (result === null) return <Missing />;

  const { matches, confidence } = result.results[result.group] ?? { matches: [], confidence: 'none' };
  const match = matches[selected];
  const others = matches.map((other, index) => ({ other, index })).filter(({ index }) => index !== selected);
  const groups = types.filter(
    ({ id: group }) => group === 'any' || group === result.group || result.results[group]?.matches.length,
  );

  return (
    <ScrollView contentInsetAdjustmentBehavior="automatic" contentContainerStyle={styles.content}>
      {match ? (
        <Species
          key={match.scientificName}
          match={match}
          heading={selected === 0 ? CONFIDENCE[confidence] : 'Could also be'}
        />
      ) : (
        <NoMatch sounds={result.otherSounds} />
      )}
      {groups.length > 1 && (
        <View style={styles.section}>
          <ThemedText type="heading">{match ? 'Not right?' : 'Know what it was?'}</ThemedText>
          <ThemedText color="textSecondary">
            Choose the kind of animal to search this recording again. Birds in the background often drown out others.
          </ThemedText>
          <View style={styles.picker}>
            <GroupPicker value={result.group} onChange={changeGroup} types={groups} />
          </View>
        </View>
      )}
      <Recordings recording={recordingName(id)} call={match?.call ? callName(id, match.call) : null} />
      {others.length > 0 && (
        <View style={styles.section}>
          <ThemedText type="heading">Could also be</ThemedText>
          {others.map(({ other, index }) => (
            <OtherMatch key={other.scientificName} match={other} onPress={() => setSelected(index)} />
          ))}
        </View>
      )}
    </ScrollView>
  );
}

function Species({ match, heading }: { match: Match; heading: string }) {
  const theme = useTheme();
  const [info, setInfo] = useState<SpeciesInfo | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let current = true;
    getSpecies(match.scientificName).then(
      (loaded) => current && setInfo(loaded),
      (reason: Error) => current && setError(reason.message),
    );
    return () => {
      current = false;
    };
  }, [match.scientificName]);

  const wikipediaUrl = info?.wikipediaUrl;
  const facts = [
    ['Family', info?.family],
    ['Order', info?.order],
    ['Conservation', info?.conservationStatus],
    ['Recorded sightings', info?.sightings?.toLocaleString()],
  ].filter((fact): fact is [string, string] => Boolean(fact[1]));

  return (
    <>
      <View style={styles.names}>
        <ThemedText type="label" color="accent">
          {heading}
        </ThemedText>
        <ThemedText type="title">{match.commonName}</ThemedText>
        <ThemedText type="latin" color="textSecondary">
          {match.scientificName}
        </ThemedText>
        {match.expectedHere === false && (
          <ThemedText type="small" color="warning">
            Rarely reported near you at this time of year, so double-check this one.
          </ThemedText>
        )}
      </View>
      {info?.photoUrl && (
        <View style={styles.photoBlock}>
          <Image
            source={info.photoUrl}
            style={[styles.photo, { backgroundColor: theme.border }]}
            contentFit="cover"
            transition={200}
            accessibilityLabel={`Photo of ${match.commonName}`}
          />
          <ThemedText type="small" color="textSecondary">
            {info.photoCredit}
          </ThemedText>
        </View>
      )}
      {!info && !error && <ActivityIndicator />}
      {error && <ThemedText color="warning">{error}</ThemedText>}
      {info?.summary && <ThemedText>{info.summary}</ThemedText>}
      {facts.length > 0 && (
        <View style={[styles.facts, { backgroundColor: theme.card, borderColor: theme.border }]}>
          {facts.map(([label, value]) => (
            <View key={label} style={styles.fact}>
              <ThemedText color="textSecondary">{label}</ThemedText>
              <ThemedText type="label" style={styles.factValue}>
                {value}
              </ThemedText>
            </View>
          ))}
        </View>
      )}
      {wikipediaUrl && (
        <View style={styles.link}>
          <Button label="Read more on Wikipedia" variant="plain" onPress={() => WebBrowser.openBrowserAsync(wikipediaUrl)} />
        </View>
      )}
    </>
  );
}

function OtherMatch({ match, onPress }: { match: Match; onPress: () => void }) {
  const theme = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      style={({ pressed }) => [
        styles.other,
        { backgroundColor: theme.card, borderColor: theme.border, opacity: pressed ? 0.7 : 1 },
      ]}>
      <ThemedText type="label">{match.commonName}</ThemedText>
      <ThemedText type="small" color="textSecondary" style={styles.italic}>
        {match.scientificName}
      </ThemedText>
    </Pressable>
  );
}

function NoMatch({ sounds }: { sounds: string[] }) {
  return (
    <View style={styles.noMatch}>
      <ThemedText type="title">No animal recognised</ThemedText>
      <ThemedText color="textSecondary">
        {sounds.length > 0 ? `It sounded more like: ${sounds.join(', ').toLowerCase()}. ` : ''}Get closer if it’s safe, keep
        still and try again while the animal is calling.
      </ThemedText>
      <Button label="Listen again" onPress={() => router.dismissTo('/')} />
    </View>
  );
}

function Missing() {
  return (
    <View style={styles.empty}>
      <ThemedText type="heading">This result is no longer saved</ThemedText>
      <Button label="Listen again" onPress={() => router.dismissTo('/')} />
    </View>
  );
}

const styles = StyleSheet.create({
  loading: { flex: 1 },
  content: {
    width: '100%',
    maxWidth: MaxContentWidth,
    alignSelf: 'center',
    padding: Spacing.four,
    paddingTop: Spacing.one,
    paddingBottom: Spacing.six,
    gap: Spacing.four,
  },
  names: { gap: Spacing.half },
  photoBlock: { gap: Spacing.one },
  photo: { width: '100%', aspectRatio: 4 / 3, borderRadius: 16 },
  facts: { borderWidth: 1, borderRadius: 16, paddingHorizontal: Spacing.three, paddingVertical: Spacing.one },
  fact: { flexDirection: 'row', justifyContent: 'space-between', gap: Spacing.three, paddingVertical: Spacing.one },
  factValue: { flexShrink: 1, textAlign: 'right' },
  link: { alignItems: 'flex-start', marginLeft: -Spacing.four },
  section: { gap: Spacing.two },
  other: { borderWidth: 1, borderRadius: 16, padding: Spacing.three },
  italic: { fontStyle: 'italic' },
  empty: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: Spacing.five, gap: Spacing.three },
  noMatch: { gap: Spacing.three, alignItems: 'flex-start' },
  picker: { alignItems: 'flex-start' },
});
