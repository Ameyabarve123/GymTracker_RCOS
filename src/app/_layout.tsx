import { Manrope_400Regular } from '@expo-google-fonts/manrope/400Regular';
import { Manrope_500Medium } from '@expo-google-fonts/manrope/500Medium';
import { Manrope_600SemiBold } from '@expo-google-fonts/manrope/600SemiBold';
import { Manrope_700Bold } from '@expo-google-fonts/manrope/700Bold';
import { Manrope_800ExtraBold } from '@expo-google-fonts/manrope/800ExtraBold';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useIsRestoring } from '@tanstack/react-query';
import { PersistQueryClientProvider } from '@tanstack/react-query-persist-client';
import { loadAsync, useFonts } from 'expo-font';
import { DarkTheme, DefaultTheme, Stack, ThemeProvider, useRouter, useSegments } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import * as SplashScreen from 'expo-splash-screen';
import { useEffect, useSyncExternalStore } from 'react';
import { Platform } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { SetupRequired } from '@/components/setup-required';
import { useTheme } from '@/hooks/use-theme';
import { AuthProvider, useAuth } from '@/lib/auth';
import { useColorScheme } from '@/lib/color-scheme';
import { useMealView } from '@/lib/meal-view';
import { persistOptions, queryClient } from '@/lib/queryClient';
import { isSupabaseConfigured } from '@/lib/supabase';

SplashScreen.preventAutoHideAsync();

// Start loading the icon font right away, so icons do not pop in after the first screen appears.
// Nothing waits for it: if it fails, each icon loads the font by itself as before.
// Skipped on web, where this file also runs on the server.
if (Platform.OS !== 'web') loadAsync(Ionicons.font).catch(() => {});

/** Sends people to the right side of the login wall, then reveals the app. */
function useAuthRedirect(ready: boolean) {
  const { session } = useAuth();
  const segments = useSegments();
  const router = useRouter();
  const signedIn = !!session;
  const inAuthGroup = segments[0] === '(auth)';

  useEffect(() => {
    if (!ready) return;
    if (!signedIn && !inAuthGroup) {
      router.replace('/login');
    } else if (signedIn && inAuthGroup) {
      router.replace('/');
    } else {
      // Only now is the correct screen showing, so the wrong one never flashes past.
      SplashScreen.hideAsync();
    }
  }, [ready, signedIn, inAuthGroup, router]);
}

function RootNavigator({ fontsReady }: { fontsReady: boolean }) {
  const { initializing } = useAuth();
  const isRestoring = useIsRestoring();
  const { ready: colorsReady } = useColorScheme();
  const { ready: mealViewReady } = useMealView();
  // The fonts, the color scheme, the meal view, the saved session and the saved data all load at the same time.
  const ready = fontsReady && colorsReady && mealViewReady && !initializing && !isRestoring;
  useAuthRedirect(ready);
  const theme = useTheme();

  // Keep the splash screen up instead of drawing screens that have nothing to show yet.
  if (!ready) return null;

  return (
    <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: theme.background } }}>
      <Stack.Screen name="(auth)" />
      <Stack.Screen name="(tabs)" />
      <Stack.Screen name="add-meal" options={{ presentation: 'modal', title: 'Log a Meal' }} />
      <Stack.Screen name="workout/[date]" options={{ title: 'Workout Details' }} />
      <Stack.Screen name="presets" options={{ title: 'Presets' }} />
      <Stack.Screen name="saved-meals" options={{ title: 'Saved Meals' }} />
    </Stack>
  );
}

const neverChanges = () => () => {};

/** False only while a web page is being matched to its server-made HTML. Always true on phones. */
function useHydrated() {
  return useSyncExternalStore(neverChanges, () => true, () => false);
}

export default function RootLayout() {
  const hydrated = useHydrated();
  const dark = useColorScheme().scheme === 'dark';
  // Android builds embed these fonts (see app.json), so this is ready on the very first render there.
  // Expo Go, iOS and web still load them here. If loading fails, system fonts are used.
  const [fontsLoaded, fontError] = useFonts({
    Manrope_400Regular,
    Manrope_500Medium,
    Manrope_600SemiBold,
    Manrope_700Bold,
    Manrope_800ExtraBold,
  });
  const fontsReady = fontsLoaded || !!fontError;

  useEffect(() => {
    if (fontsReady && !isSupabaseConfigured) SplashScreen.hideAsync();
  }, [fontsReady]);

  // The server cannot know the screen size or theme, so web draws nothing until it can match them.
  if (!hydrated) return null;

  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <SafeAreaProvider>
        <ThemeProvider value={dark ? DarkTheme : DefaultTheme}>
          <StatusBar style={dark ? 'light' : 'dark'} />
          {isSupabaseConfigured ? (
            <PersistQueryClientProvider client={queryClient} persistOptions={persistOptions}>
              <AuthProvider>
                <RootNavigator fontsReady={fontsReady} />
              </AuthProvider>
            </PersistQueryClientProvider>
          ) : (
            <SetupRequired />
          )}
        </ThemeProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}
