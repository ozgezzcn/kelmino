import { useState } from 'react';
import { Pressable, StyleSheet, Text, View, type StyleProp, type TextStyle } from 'react-native';

import { useT } from '@/i18n';
import { TYPE } from '@/theme/tokens';

import { overflowsClamp } from './expandable';

interface ExpandableTextProps {
  text: string;
  /** Lines shown before "Read more". */
  lines: number;
  style: StyleProp<TextStyle>;
  linkColor: string;
  maxFontSizeMultiplier?: number;
  testID?: string;
}

/**
 * A long definition, clamped to a few lines with "Read more" / "Show less". The button appears
 * only when the text really overflows at the current width and font size: an invisible copy of
 * the full text is measured beside the clamped one (works on native and web alike). The text
 * itself is never shortened or rewritten.
 */
export function ExpandableText({ text, lines, style, linkColor, maxFontSizeMultiplier, testID }: ExpandableTextProps) {
  const m = useT();
  const [expanded, setExpanded] = useState(false);
  const [fullHeight, setFullHeight] = useState(0);
  const [clampedHeight, setClampedHeight] = useState(0);
  const [shownText, setShownText] = useState(text);
  // Another text (next card, another language): start collapsed and measure again.
  if (shownText !== text) {
    setShownText(text);
    setExpanded(false);
  }
  const overflows = overflowsClamp(fullHeight, clampedHeight);
  return (
    <View style={styles.wrap}>
      <Text
        style={style}
        numberOfLines={expanded ? undefined : lines}
        maxFontSizeMultiplier={maxFontSizeMultiplier}
        onLayout={(e) => !expanded && setClampedHeight(e.nativeEvent.layout.height)}
        testID={testID}
      >
        {text}
      </Text>
      <Text
        style={[style, styles.measure]}
        maxFontSizeMultiplier={maxFontSizeMultiplier}
        onLayout={(e) => setFullHeight(e.nativeEvent.layout.height)}
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
        aria-hidden
        pointerEvents="none"
      >
        {text}
      </Text>
      {overflows && (
        <Pressable
          onPress={() => setExpanded((v) => !v)}
          accessibilityRole="button"
          accessibilityState={{ expanded }}
          hitSlop={6}
          style={styles.toggle}
          testID={testID ? `${testID}-more` : undefined}
        >
          <Text style={[styles.toggleText, { color: linkColor }]} maxFontSizeMultiplier={1.4}>
            {expanded ? m.learning.showLess : m.learning.readMore}
          </Text>
        </Pressable>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { overflow: 'hidden' },
  // Same width as the visible text, out of sight and out of the way.
  measure: { position: 'absolute', left: 0, right: 0, top: 0, opacity: 0 },
  toggle: { alignSelf: 'flex-start', minHeight: 44, justifyContent: 'center' },
  toggleText: { ...TYPE.label, fontSize: 15 },
});
