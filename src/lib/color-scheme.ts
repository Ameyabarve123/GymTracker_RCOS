import AsyncStorage from '@react-native-async-storage/async-storage';
import { useSyncExternalStore } from 'react';
import { Appearance, Platform } from 'react-native';

import { Colors, DEFAULT_SCHEME, type ColorScheme } from '@/constants/theme';

/** The color scheme picked in Profile. It is saved on this phone, not on the account. */

const STORAGE_KEY = 'gymtracker-color-scheme';

type Snapshot = { scheme: ColorScheme; ready: boolean };

const initial: Snapshot = { scheme: DEFAULT_SCHEME, ready: false };
let snapshot = initial;
const listeners = new Set<() => void>();

function publish(next: Snapshot) {
  snapshot = next;
  // Keeps system pieces such as alerts and the keyboard light or dark to match.
  if (Platform.OS !== 'web') Appearance.setColorScheme(next.scheme === 'dark' ? 'dark' : 'light');
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

async function load() {
  let scheme: ColorScheme = DEFAULT_SCHEME;
  try {
    const saved = await AsyncStorage.getItem(STORAGE_KEY);
    if (saved && Object.hasOwn(Colors, saved)) scheme = saved as ColorScheme;
  } catch {
    // Unreadable storage only means the default colors.
  }
  // Someone may already have picked one while this was loading.
  if (!snapshot.ready) publish({ scheme, ready: true });
}

// The web version also runs on a server, which has no storage.
if (typeof window !== 'undefined') void load();

export function setColorScheme(scheme: ColorScheme) {
  publish({ scheme, ready: true });
  AsyncStorage.setItem(STORAGE_KEY, scheme).catch(() => {});
}

/** `ready` turns true once the saved choice is known, so the app never flashes the wrong colors. */
export function useColorScheme(): Snapshot {
  return useSyncExternalStore(subscribe, () => snapshot, () => initial);
}
