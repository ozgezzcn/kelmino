import { useFonts } from 'expo-font';
import { Stack } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import * as SystemUI from 'expo-system-ui';
import { useEffect, useState } from 'react';
import { AppState } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { ThemeFade } from '@/components/ThemeFade';
import { gameService, startGameService, useLibrary } from '@/features/game/service';
import { wordsService } from '@/features/words/service';
import { useI18n } from '@/i18n';
import { useSettings } from '@/store/settingsStore';
import { FONT_ASSETS } from '@/theme/fonts';
import { useReduceMotion } from '@/theme/useReduceMotion';
import { useTheme } from '@/theme/useTheme';

SplashScreen.preventAutoHideAsync().catch(() => undefined);

export default function RootLayout() {
  const [fontsLoaded, fontError] = useFonts(FONT_ASSETS);
  const libraryReady = useLibrary((l) => l.phase === 'ready');
  const theme = useTheme();
  const reduced = useReduceMotion();
  // The splash stays up until fonts, settings and saved games are loaded: no flash of the
  // wrong theme and no empty "new player" screen before the real state is known.
  // Only the first load holds the splash. Switching the game language loads the other
  // language's library: screens stay mounted (an open introduction keeps its step) and show
  // that library's state when it arrives.
  const [started, setStarted] = useState(false);
  const ready = started || ((fontsLoaded || fontError !== null) && libraryReady);
  // Adjusting state while rendering (React's "information from previous renders" pattern).
  if (ready && !started) setStarted(true);

  useEffect(() => {
    void startGameService().then(() => wordsService.load());
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') {
        // The device language may have changed while the app was away ("System" follows it).
        useI18n.getState().refreshSystem(useSettings.getState().appLanguage);
        void gameService.refresh();
      } else void gameService.flush();
    });
    return () => sub.remove();
  }, []);

  useEffect(() => {
    if (ready) SplashScreen.hideAsync().catch(() => undefined);
  }, [ready]);

  useEffect(() => {
    SystemUI.setBackgroundColorAsync(theme.palette.bg).catch(() => undefined);
  }, [theme.palette.bg]);

  if (!ready) return null;

  return (
    <SafeAreaProvider>
      <StatusBar style={theme.scheme === 'dark' ? 'light' : 'dark'} />
      <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: theme.palette.bg }, animation: reduced ? 'none' : 'slide_from_right' }}>
        <Stack.Screen name="(tabs)" />
        {/* The game is full screen, above the tabs; leaving it in any way (button, swipe, Android back) flushes the draft on unmount. */}
        <Stack.Screen name="play" options={{ animation: reduced ? "none" : "fade_from_bottom" }} />
        <Stack.Screen name="history" />
        <Stack.Screen name="help" />
        <Stack.Screen name="licences" />
        <Stack.Screen name="word/[word]" />
        <Stack.Screen name="review" options={{ animation: reduced ? 'none' : 'fade_from_bottom' }} />
        {/* The introduction: no swipe back into the app before it is finished or skipped. */}
        <Stack.Screen name="onboarding" options={{ gestureEnabled: false, animation: reduced ? 'none' : 'fade' }} />
      </Stack>
      <ThemeFade background={theme.palette.bg} />
    </SafeAreaProvider>
  );
}
