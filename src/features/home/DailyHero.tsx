import { useEffect, useRef, useState } from "react";
import {
  Pressable,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from "react-native";
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withSequence,
  withSpring,
  withTiming,
} from "react-native-reanimated";
import Svg, {
  Circle,
  Defs,
  LinearGradient,
  Rect,
  Stop,
} from "react-native-svg";

import { CalendarIcon, PlayIcon, RefreshIcon } from "@/components/icons";
import { MinoAnimated } from "@/components/MinoAnimated";
import type { MinoExpression } from "@/components/Mino";
import { TactileButton } from "@/components/TactileButton";
import { attemptsForLength, DAILY_WORD_LENGTH } from "@/game/rules";
import type { WeekDay } from "@/game/statistics";
import { useT, type Messages } from "@/i18n";
import { MOTION, RADIUS, SHADOW, SPACE, TYPE } from "@/theme/tokens";
import type { Theme } from "@/theme/useTheme";

import { Countdown } from "./Countdown";
import type { DailyHero as HeroState } from "./homeState";

interface DailyHeroProps {
  theme: Theme;
  hero: HeroState;
  puzzleNumber: number | null;
  week: readonly WeekDay[] | null;
  /** Any official daily finished before: past days without one then read as "missed". */
  hasPlayed: boolean;
  reduced: boolean;
  busy: boolean;
  onOpen(): void;
  onRetry(): void;
}

const DAILY_TRIES = attemptsForLength(DAILY_WORD_LENGTH);


/** The decorative tiles animate in once per app launch, not on every return to Home. */
let tilesIntroPlayed = false;

const EXPRESSION: Record<Exclude<HeroState["kind"], "unavailable">, MinoExpression> = {
  new: "curious",
  playing: "encouraging",
  won: "celebrating",
  lost: "encouraging",
};

function heroCopy(kind: Exclude<HeroState["kind"], "unavailable">, m: Messages) {
  const h = m.home.hero;
  return {
    new: { title: h.newTitle, cta: h.newCta },
    playing: { title: h.playingTitle, cta: h.playingCta },
    won: { title: h.wonTitle, cta: h.viewResult },
    lost: { title: h.lostTitle, cta: h.viewResult },
  }[kind];
}

function metaLine(hero: HeroState, m: Messages): string {
  const h = m.home.hero;
  switch (hero.kind) {
    case "new":
      return h.metaNew(DAILY_WORD_LENGTH, DAILY_TRIES);
    case "playing":
      return h.metaPlaying(hero.used, hero.maxAttempts, DAILY_WORD_LENGTH);
    case "won":
      return h.metaWon(hero.attempts, hero.maxAttempts);
    case "lost":
      return h.metaLost;
    default:
      return "";
  }
}

/** Concept E's hero: the strongest element on Home, one per day, never hinting at the word. */
export function DailyHero({
  theme,
  hero,
  puzzleNumber,
  week,
  hasPlayed,
  reduced,
  busy,
  onOpen,
  onRetry,
}: DailyHeroProps) {
  const { width } = useWindowDimensions();
  const m = useT();
  if (hero.kind === "unavailable")
    return (
      <UnavailableCard
        theme={theme}
        hero={hero}
        busy={busy}
        onRetry={onRetry}
      />
    );

  const p = theme.palette;
  const copy = { ...heroCopy(hero.kind, m), expression: EXPRESSION[hero.kind] };
  const done = hero.kind === "won" || hero.kind === "lost";
  // Card inner width → tile size, so tiles and Mino never overlap (320 pt up to tablets).
  const inner = Math.min(width, 560) - SPACE[4] * 2 - SPACE[5] * 2;
  const minoSize = inner < 280 ? 62 : 76;
  const tile = Math.max(
    30,
    Math.min(42, Math.floor((inner - minoSize - SPACE[3] - 4 * 7) / 5)),
  );
  const onCard = "#FFFFFF";

  return (
    <View style={[styles.shadow, { boxShadow: SHADOW[theme.scheme].glow }]}>
      <View style={styles.card}>
        <HeroBackground scheme={theme.scheme} />
        <View style={styles.topRow}>
          <View
            style={styles.pill}
            accessible
            accessibilityLabel={m.home.hero.a11y(puzzleNumber)}
          >
            <CalendarIcon color={onCard} size={15} />
            <Text
              style={[styles.pillText, { color: onCard }]}
              maxFontSizeMultiplier={1.3}
              numberOfLines={1}
            >
              {m.home.hero.pill(puzzleNumber)}
            </Text>
          </View>
          <Countdown label={done ? m.home.hero.nextIn : m.home.hero.endsIn} color={onCard} />
        </View>

        <View style={styles.middle}>
          <DecorTiles
            size={tile}
            state={hero.kind}
            reduced={reduced}
            theme={theme}
          />
          <MinoButton
            expression={copy.expression}
            size={minoSize}
            theme={theme}
            reduced={reduced}
          />
        </View>

        <View>
          <Text
            style={[styles.title, { color: onCard }]}
            accessibilityRole="header"
            maxFontSizeMultiplier={1.3}
          >
            {copy.title}
          </Text>
          <Text
            style={[styles.meta, { color: onCard }]}
            maxFontSizeMultiplier={1.4}
          >
            {metaLine(hero, m)}
          </Text>
        </View>

        {week && (
          <HeroWeek
            week={week}
            hasPlayed={hasPlayed}
            reduced={reduced}
            theme={theme}
          />
        )}

        <TactileButton
          label={copy.cta}
          variant={done ? "secondary" : "accent"}
          theme={theme}
          onPress={onOpen}
          disabled={busy}
          icon={done ? undefined : <PlayIcon color={p.onAccent} />}
          size="large"
        />
      </View>
    </View>
  );
}

function HeroBackground({ scheme }: { scheme: Theme["scheme"] }) {
  const [a, b] =
    scheme === "dark" ? ["#7356F4", "#3F28B0"] : ["#7458F6", "#4E31DA"];
  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="none">
      <Svg
        width="100%"
        height="100%"
        preserveAspectRatio="none"
        viewBox="0 0 100 100"
      >
        <Defs>
          <LinearGradient id="hero" x1="0" y1="0" x2="0.9" y2="1">
            <Stop offset="0" stopColor={a} />
            <Stop offset="1" stopColor={b} />
          </LinearGradient>
        </Defs>
        <Rect width="100" height="100" fill="url(#hero)" />
        {/* One soft shape for depth; nothing else decorative. */}
        <Circle cx="96" cy="92" r="42" fill="#FFFFFF" opacity={0.06} />
      </Svg>
    </View>
  );
}

/**
 * Five decorative tiles. Their look depends only on today's state (never on the answer
 * or the guesses): question marks before and during play, checks after a win.
 */
function DecorTiles({
  size,
  state,
  reduced,
  theme,
}: {
  size: number;
  state: HeroState["kind"];
  reduced: boolean;
  theme: Theme;
}) {
  const won = state === "won";
  return (
    <View
      style={styles.tiles}
      importantForAccessibility="no-hide-descendants"
      accessibilityElementsHidden
      aria-hidden
    >
      {Array.from({ length: 5 }, (_, i) => (
        <DecorTile
          key={i}
          index={i}
          size={size}
          won={won}
          reduced={reduced}
          theme={theme}
        />
      ))}
    </View>
  );
}

function DecorTile({
  index,
  size,
  won,
  reduced,
  theme,
}: {
  index: number;
  size: number;
  won: boolean;
  reduced: boolean;
  theme: Theme;
}) {
  const lifted = index % 2 === 1;
  const intro = useSharedValue(tilesIntroPlayed || reduced ? 1 : 0);
  useEffect(() => {
    if (intro.value === 1) return;
    intro.value = withDelay(120 + index * 70, withSpring(1, MOTION.spring.pop));
    if (index === 4) tilesIntroPlayed = true;
  }, [index, intro]);
  const style = useAnimatedStyle(() => ({
    opacity: Math.min(1, intro.value * 1.4),
    transform: [
      { translateY: (1 - intro.value) * 14 },
      { rotate: `${(index - 2) * 2}deg` },
    ],
  }));
  const face = won ? theme.tile.correct.fill : lifted ? "#E9E3FF" : "#FFFFFF";
  const edge = won ? theme.tile.correct.edge : "#C8BCF5";
  const ink = won ? theme.tile.correct.text : "#5B3FE0";
  return (
    <Animated.View style={[{ width: size, height: size + 4 }, style]}>
      <View
        style={[
          styles.tileEdge,
          { backgroundColor: edge, borderRadius: size * 0.26 },
        ]}
      />
      <View
        style={[
          styles.tileFace,
          {
            width: size,
            height: size,
            backgroundColor: face,
            borderRadius: size * 0.26,
          },
        ]}
      >
        <Text
          style={[
            styles.tileText,
            { color: ink, fontSize: size * 0.5, lineHeight: size * 0.62 },
          ]}
          allowFontScaling={false}
        >
          {won ? "✓" : "?"}
        </Text>
      </View>
    </Animated.View>
  );
}

/** Mino reacts to a tap with a short happy hop; tapping again restarts it. */
function MinoButton({
  expression,
  size,
  theme,
  reduced,
}: {
  expression: MinoExpression;
  size: number;
  theme: Theme;
  reduced: boolean;
}) {
  const m = useT();
  const [taps, setTaps] = useState(0);
  const [cheer, setCheer] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    [],
  );
  return (
    <Pressable
      onPress={() => {
        setTaps((n) => n + 1);
        setCheer(true);
        if (timer.current) clearTimeout(timer.current);
        timer.current = setTimeout(() => setCheer(false), 900);
      }}
      accessibilityRole="button"
      accessibilityLabel={m.home.hero.mascotA11y(m.moods[cheer ? "happy" : expression])}
      accessibilityHint={m.home.hero.mascotHint}
      hitSlop={6}
    >
      {/* One screen-reader stop: the pressable carries the label, the drawing is hidden. */}
      <View
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
        aria-hidden
      >
        <MinoAnimated
          expression={cheer ? "happy" : expression}
          size={size}
          scheme={theme.scheme}
          reactKey={`tap-${taps}`}
          reduced={reduced}
        />
      </View>
    </Pressable>
  );
}

function HeroWeek({
  week,
  hasPlayed,
  reduced,
  theme,
}: {
  week: readonly WeekDay[];
  hasPlayed: boolean;
  reduced: boolean;
  theme: Theme;
}) {
  const m = useT();
  return (
    <View
      style={styles.week}
      accessibilityRole="summary"
      accessibilityLabel={m.home.hero.week}
    >
      {week.map((d, i) => (
        <WeekDot
          key={d.dateUtc}
          day={d}
          index={i}
          quiet={!hasPlayed && d.state === "missed"}
          reduced={reduced}
          theme={theme}
        />
      ))}
    </View>
  );
}

/** `quiet`: a past day before the player's first daily is shown as a plain day, not as missed. */
function WeekDot({
  day,
  index,
  quiet,
  reduced,
  theme,
}: {
  day: WeekDay;
  index: number;
  quiet: boolean;
  reduced: boolean;
  theme: Theme;
}) {
  const m = useT();
  const p = theme.palette;
  const scale = useSharedValue(1);
  const last = useRef(day.state);
  useEffect(() => {
    // A one-off pop when today's result arrives while Home is mounted (not on every visit).
    if (
      last.current !== day.state &&
      day.isToday &&
      (day.state === "won" || day.state === "lost") &&
      !reduced
    ) {
      scale.value = withSequence(
        withTiming(1.25, { duration: 160 }),
        withSpring(1, MOTION.spring.bouncy),
      );
    }
    last.current = day.state;
  }, [day.state, day.isToday, reduced, scale]);
  const style = useAnimatedStyle(() => ({
    transform: [{ scale: scale.value }],
  }));

  const look = {
    won: { bg: p.accent, border: p.accent, mark: "✓", ink: p.onAccent },
    lost: {
      bg: "rgba(16,6,64,0.3)",
      border: "transparent",
      mark: "✕",
      ink: "#FFFFFF",
    },
    missed: {
      bg: "rgba(16,6,64,0.18)",
      border: "transparent",
      mark: "–",
      ink: "#FFFFFF",
    },
    today: {
      bg: "rgba(255,255,255,0.08)",
      border: "#FFFFFF",
      mark: "",
      ink: "#FFFFFF",
    },
    upcoming: {
      bg: "rgba(255,255,255,0.12)",
      border: "transparent",
      mark: "",
      ink: "#FFFFFF",
    },
  }[quiet ? "upcoming" : day.state];
  return (
    <View
      style={styles.dayCol}
      accessible
      accessibilityLabel={m.home.hero.dayA11y(m.dates.weekdays[index] ?? "", day.isToday, quiet ? m.home.hero.dayState.none : m.home.hero.dayState[day.state])}
    >
      <Animated.View
        style={[
          styles.dot,
          {
            backgroundColor: look.bg,
            borderColor: day.isToday ? "#FFFFFF" : look.border,
            borderWidth: day.isToday || day.state === "today" ? 2.5 : 0,
          },
          style,
        ]}
      >
        {look.mark !== "" && (
          <Text
            style={[styles.dotMark, { color: look.ink }]}
            allowFontScaling={false}
          >
            {look.mark}
          </Text>
        )}
      </Animated.View>
      <Text
        style={[
          styles.dayLetter,
          { color: "#FFFFFF" },
        ]}
        allowFontScaling={false}
      >
        {m.dates.weekdayLetters[index]}
      </Text>
    </View>
  );
}

function UnavailableCard({
  theme,
  hero,
  busy,
  onRetry,
}: {
  theme: Theme;
  hero: Extract<HeroState, { kind: "unavailable" }>;
  busy: boolean;
  onRetry(): void;
}) {
  const p = theme.palette;
  const m = useT();
  const text = m.home.hero.unavailable[hero.reason];
  return (
    <View
      style={[
        styles.unavailable,
        { backgroundColor: p.surface, borderColor: p.line },
      ]}
    >
      <View style={styles.unavailableRow}>
        <MinoAnimated
          expression="surprised"
          size={60}
          scheme={theme.scheme}
          reactKey="unavailable"
          reduced
        />
        <View style={styles.grow}>
          <Text
            style={[styles.unavailableTitle, { color: p.text }]}
            accessibilityRole="header"
          >
            {m.home.hero.unavailableTitle}
          </Text>
          <Text style={[styles.unavailableText, { color: p.text2 }]}>
            {text}
          </Text>
        </View>
      </View>
      {hero.canRetry && (
        <TactileButton
          label={m.common.tryAgain}
          variant="secondary"
          theme={theme}
          onPress={onRetry}
          disabled={busy}
          icon={<RefreshIcon color={p.text} />}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  shadow: { borderRadius: RADIUS.xl },
  card: {
    borderRadius: RADIUS.xl,
    overflow: "hidden",
    paddingHorizontal: SPACE[5],
    paddingVertical: SPACE[4],
    gap: SPACE[3],
  },
  topRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    justifyContent: "space-between",
    columnGap: SPACE[2],
    rowGap: SPACE[2],
  },
  pill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: SPACE[3],
    paddingVertical: 6,
    borderRadius: RADIUS.sm,
    // A darker tint (not a lighter one) keeps white text ≥ 4.5:1 at the gradient's light corner.
    backgroundColor: "rgba(16,6,64,0.2)",
    flexShrink: 0,
  },
  pillText: { ...TYPE.label },
  middle: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: SPACE[3],
  },
  tiles: { flexDirection: "row", gap: 7, flexShrink: 1 },
  tileEdge: { position: "absolute", left: 0, right: 0, top: 4, bottom: 0 },
  tileFace: { alignItems: "center", justifyContent: "center" },
  tileText: { fontFamily: TYPE.button.fontFamily },
  title: { ...TYPE.title1 },
  meta: { ...TYPE.callout, marginTop: 2 },
  week: {
    flexDirection: "row",
    justifyContent: "space-between",
    backgroundColor: "rgba(20, 8, 80, 0.22)",
    borderRadius: RADIUS.md,
    paddingVertical: SPACE[2],
    paddingHorizontal: SPACE[2],
  },
  dayCol: { alignItems: "center", gap: 4, minWidth: 30 },
  dot: {
    width: 28,
    height: 28,
    borderRadius: 14,
    alignItems: "center",
    justifyContent: "center",
  },
  dotMark: { fontFamily: TYPE.button.fontFamily, fontSize: 14, lineHeight: 18 },
  dayLetter: { ...TYPE.label, fontSize: 11, lineHeight: 13 },
  unavailable: {
    borderRadius: RADIUS.xl,
    borderWidth: 1,
    padding: SPACE[5],
    gap: SPACE[4],
  },
  unavailableRow: { flexDirection: "row", alignItems: "center", gap: SPACE[3] },
  grow: { flex: 1, gap: 2 },
  unavailableTitle: { ...TYPE.title2 },
  unavailableText: { ...TYPE.callout },
});
