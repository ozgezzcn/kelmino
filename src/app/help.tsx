import { useLocalSearchParams } from 'expo-router';
import { ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ScreenHeader } from '@/components/ScreenHeader';
import { HowToPlay, TileFeedback } from '@/features/help/HowToPlay';
import { useT } from '@/i18n';
import { SPACE } from '@/theme/tokens';
import { useTheme } from '@/theme/useTheme';

/** How to play, or only the tile colours (`?topic=tiles`). Works offline. */
export default function HelpScreen() {
  const theme = useTheme();
  const m = useT();
  const insets = useSafeAreaInsets();
  const { topic } = useLocalSearchParams<{ topic?: string }>();
  const tiles = topic === 'tiles';
  return (
    <View style={[styles.root, { backgroundColor: theme.palette.bg, paddingTop: insets.top + SPACE[2] }]}>
      <View style={styles.header}>
        <ScreenHeader title={tiles ? m.help.tileColours : m.help.howToPlay} theme={theme} />
      </View>
      <ScrollView contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + SPACE[6] }]}>
        {tiles ? <TileFeedback theme={theme} /> : <HowToPlay theme={theme} />}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  header: { paddingHorizontal: SPACE[4], maxWidth: 560, width: '100%', alignSelf: 'center' },
  content: { padding: SPACE[4], paddingTop: SPACE[3], maxWidth: 560, width: '100%', alignSelf: 'center' },
});
