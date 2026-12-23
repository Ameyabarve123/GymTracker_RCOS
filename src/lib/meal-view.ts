import AsyncStorage from '@react-native-async-storage/async-storage';
import { useSyncExternalStore } from 'react';

/**
 * Whether meals with a photo show as image cards or as plain rows. One choice for saved and logged
 * meals, saved on this phone, not on the account.
 */

const STORAGE_KEY = 'gymtracker-meal-images';

type Snapshot = { showImages: boolean; ready: boolean };

const initial: Snapshot = { showImages: true, ready: false };
let snapshot = initial;
const listeners = new Set<() => void>();

function publish(next: Snapshot) {
  snapshot = next;
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

async function load() {
  let showImages = true;
  try {
    showImages = (await AsyncStorage.getItem(STORAGE_KEY)) !== 'off';
  } catch {
    // Unreadable storage only means the default view.
  }
  // Someone may already have picked one while this was loading.
  if (!snapshot.ready) publish({ showImages, ready: true });
}

// The web version also runs on a server, which has no storage.
if (typeof window !== 'undefined') void load();

export function setShowMealImages(showImages: boolean) {
  publish({ showImages, ready: true });
  AsyncStorage.setItem(STORAGE_KEY, showImages ? 'on' : 'off').catch(() => {});
}

/** `ready` turns true once the saved choice is known, so the app never flashes the wrong view. */
export function useMealView(): Snapshot {
  return useSyncExternalStore(subscribe, () => snapshot, () => initial);
}
