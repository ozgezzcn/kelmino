import { Tabs } from 'expo-router/js-tabs';

import { TabBar } from '@/components/TabBar';
import { useT } from '@/i18n';
import { useTheme } from '@/theme/useTheme';

/**
 * Play / Words / Stats / Settings. Tab screens stay mounted once visited (no remount, no reload of
 * saved games on every switch); the game itself is a full-screen route above the tabs.
 */
export default function TabsLayout() {
  const theme = useTheme();
  const m = useT();
  return (
    <Tabs
      tabBar={(props) => <TabBar {...props} />}
      screenOptions={{
        headerShown: false,
        lazy: true,
        sceneStyle: { backgroundColor: theme.palette.bg },
      }}
    >
      <Tabs.Screen name="index" options={{ title: m.tabs.play }} />
      <Tabs.Screen name="words" options={{ title: m.tabs.words }} />
      <Tabs.Screen name="stats" options={{ title: m.tabs.stats }} />
      <Tabs.Screen name="settings" options={{ title: m.tabs.settings }} />
    </Tabs>
  );
}
