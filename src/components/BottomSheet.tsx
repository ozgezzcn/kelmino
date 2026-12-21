import { useEffect, useRef, useState, type ComponentRef, type ReactNode, type RefObject } from 'react';
import { Modal, Pressable, StyleSheet, Text, View, type GestureResponderEvent } from 'react-native';
import Animated, { Easing, useAnimatedStyle, useSharedValue, withSpring, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { scheduleOnRN } from 'react-native-worklets';

import { useT } from '@/i18n';
import { MOTION, RADIUS, SHADOW, SPACE, TYPE } from '@/theme/tokens';
import { useReduceMotion } from '@/theme/useReduceMotion';
import type { Theme } from '@/theme/useTheme';
import { focusElement } from '@/utils/focus';

import { CloseIcon } from './icons';

interface BottomSheetProps {
  visible: boolean;
  title: string;
  theme: Theme;
  onClose(): void;
  /** Gets focus back once the sheet has closed (the control that opened it). */
  returnFocusRef?: RefObject<HostView | null>;
  /** `light`: a faint backdrop, so what is behind (the game board) stays easy to see. */
  backdrop?: 'normal' | 'light';
  children: ReactNode;
}

export type HostView = ComponentRef<typeof View>;

const DISMISS_DISTANCE = 90;
const DISMISS_VELOCITY = 0.9;
const OFFSCREEN = 900;

/**
 * Modal bottom sheet without extra dependencies: backdrop fade + slide-up (Reanimated),
 * drag down on the handle/header to dismiss (PanResponder), Android back closes it, the
 * close button takes focus on open and focus returns to the opener on close. With
 * Reduce Motion it simply appears and disappears.
 */
export function BottomSheet({ visible, title, theme, onClose, returnFocusRef, backdrop = 'normal', children }: BottomSheetProps) {
  const p = theme.palette;
  const insets = useSafeAreaInsets();
  const reduced = useReduceMotion();
  const [mounted, setMounted] = useState(visible);
  const y = useSharedValue(OFFSCREEN);
  const fade = useSharedValue(0);
  const height = useRef(0);
  const closeRef = useRef<HostView>(null);
  /** Drag in progress on the header: start point and last sample for the release speed. */
  const drag = useRef<{ y0: number; y: number; t: number; v: number } | null>(null);

  if (visible && !mounted) setMounted(true);

  useEffect(() => {
    if (!mounted) return;
    if (visible) {
      if (reduced) {
        y.set(0);
        fade.set(1);
      } else {
        fade.set(withTiming(1, { duration: MOTION.duration.base }));
        y.set(withSpring(0, { mass: 1, stiffness: 420, damping: 38 }));
      }
      const t = setTimeout(() => focusElement(closeRef.current), reduced ? 0 : MOTION.duration.base);
      return () => clearTimeout(t);
    }
    const finish = () => setMounted(false);
    if (reduced) {
      finish();
      return;
    }
    fade.set(withTiming(0, { duration: MOTION.duration.fast }));
    y.set(
      withTiming(height.current || OFFSCREEN, { duration: MOTION.duration.base, easing: Easing.in(Easing.quad) }, (done) => {
        if (done) scheduleOnRN(finish);
      }),
    );
  }, [visible, mounted, reduced, y, fade, returnFocusRef]);

  // Drag the handle/header down to dismiss (plain responder events, no gesture library).
  const onGrant = (e: GestureResponderEvent) => {
    const { pageY, timestamp } = e.nativeEvent;
    drag.current = { y0: pageY, y: pageY, t: timestamp, v: 0 };
  };
  const onMove = (e: GestureResponderEvent) => {
    const d = drag.current;
    if (!d) return;
    const { pageY, timestamp } = e.nativeEvent;
    const dt = Math.max(1, timestamp - d.t);
    drag.current = { y0: d.y0, y: pageY, t: timestamp, v: (pageY - d.y) / dt };
    y.set(Math.max(0, pageY - d.y0));
  };
  const onRelease = () => {
    const d = drag.current;
    drag.current = null;
    if (d && (d.y - d.y0 > DISMISS_DISTANCE || d.v > DISMISS_VELOCITY)) onClose();
    else y.set(withSpring(0, MOTION.spring.press));
  };

  const wasMounted = useRef(mounted);
  useEffect(() => {
    if (wasMounted.current && !mounted) {
      const t = setTimeout(() => focusElement(returnFocusRef?.current ?? null), 0);
      wasMounted.current = mounted;
      return () => clearTimeout(t);
    }
    wasMounted.current = mounted;
  }, [mounted, returnFocusRef]);

  const closeLabel = useT().sheet.close;
  const sheetStyle = useAnimatedStyle(() => ({ transform: [{ translateY: y.value }] }));
  const scrimStyle = useAnimatedStyle(() => ({ opacity: fade.value }));

  if (!mounted) return null;
  return (
    <Modal visible transparent animationType="none" onRequestClose={onClose} statusBarTranslucent navigationBarTranslucent>
      <Animated.View style={[StyleSheet.absoluteFill, backdrop === 'light' ? styles.scrimLight : styles.scrim, scrimStyle]}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessibilityLabel={closeLabel} importantForAccessibility="no" />
      </Animated.View>
      <Animated.View
        onLayout={(e) => {
          height.current = e.nativeEvent.layout.height;
        }}
        style={[
          styles.sheet,
          { backgroundColor: p.surface, paddingBottom: insets.bottom + SPACE[4], boxShadow: SHADOW[theme.scheme].raised },
          sheetStyle,
        ]}
        accessibilityViewIsModal
        aria-modal
        role="dialog"
        aria-label={title}
      >
        <View
          style={styles.header}
          onMoveShouldSetResponder={(e) => e.nativeEvent.touches.length <= 1}
          onResponderGrant={onGrant}
          onResponderMove={onMove}
          onResponderRelease={onRelease}
          onResponderTerminate={onRelease}
        >
          <View style={[styles.handle, { backgroundColor: p.lineStrong }]} />
          <View style={styles.titleRow}>
            <Text style={[styles.title, { color: p.text }]} accessibilityRole="header" maxFontSizeMultiplier={1.4}>
              {title}
            </Text>
            <Pressable
              ref={closeRef}
              onPress={onClose}
              accessibilityRole="button"
              accessibilityLabel={closeLabel}
              hitSlop={6}
              style={({ pressed }) => [styles.close, { backgroundColor: pressed ? p.line : p.surface2 }]}
            >
              <CloseIcon color={p.text} size={20} />
            </Pressable>
          </View>
        </View>
        {children}
      </Animated.View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  scrim: { backgroundColor: 'rgba(12, 8, 40, 0.5)' },
  scrimLight: { backgroundColor: 'rgba(12, 8, 40, 0.16)' },
  sheet: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    maxWidth: 560,
    alignSelf: 'center',
    width: '100%',
    borderTopLeftRadius: RADIUS.xl,
    borderTopRightRadius: RADIUS.xl,
    paddingHorizontal: SPACE[5],
    gap: SPACE[4],
  },
  header: { paddingTop: SPACE[2], gap: SPACE[3] },
  handle: { alignSelf: 'center', width: 40, height: 5, borderRadius: 3 },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: SPACE[3] },
  title: { ...TYPE.title2, flex: 1 },
  close: { width: 40, height: 40, borderRadius: RADIUS.sm, alignItems: 'center', justifyContent: 'center' },
});
