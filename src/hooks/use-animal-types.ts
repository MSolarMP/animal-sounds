import AsyncStorage from '@react-native-async-storage/async-storage';
import { useEffect, useState } from 'react';

import { getAnimalTypes } from '@/lib/api';
import type { AnimalType } from '@/lib/types';

const KEY = 'animal-types';

/** Used until the server has answered once. */
const DEFAULTS: AnimalType[] = [
  { id: 'any', label: 'Any animal' },
  { id: 'bird', label: 'Bird' },
  { id: 'mammal', label: 'Mammal' },
  { id: 'amphibian', label: 'Frog or toad' },
  { id: 'insect', label: 'Insect' },
  { id: 'reptile', label: 'Reptile' },
];

/** The kinds of animal come from the server, so a new one needs no app update. */
export function useAnimalTypes(): AnimalType[] {
  const [types, setTypes] = useState(DEFAULTS);

  useEffect(() => {
    let active = true;
    async function load() {
      const stored = await AsyncStorage.getItem(KEY);
      if (stored && active) setTypes(JSON.parse(stored));
      const latest = await getAnimalTypes();
      if (active) setTypes(latest);
      await AsyncStorage.setItem(KEY, JSON.stringify(latest));
    }
    load().catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  return types;
}
