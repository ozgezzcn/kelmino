import { useEffect, useMemo, useRef, useState } from 'react';
import { AccessibilityInfo, Pressable, StyleSheet, Text, View } from 'react-native';

import type { HostView } from '@/components/BottomSheet';
import { BulbIcon } from '@/components/icons';
import { MinoAnimated } from '@/components/MinoAnimated';
import { meaningHintFor, openedMeaningHint } from '@/features/learning/meaningHintData';
import { offersHelp } from '@/game/difficulty';
import { getGameStatus } from '@/game/engine';
import { allowanceOf, ghostLetters, helpOf, helpStatus, knownPositions, type HelpEvent, type HelpStatus, type MeaningSource } from '@/game/help';
import type { GameState, GameStatus } from '@/game/types';
import { useLanguage, useT } from '@/i18n';
import { gameStore, useGameStore } from '@/store/gameStoreInstance';
import { useSettings } from '@/store/settingsStore';
import { FONT, RADIUS } from '@/theme/tokens';
import type { Theme } from '@/theme/useTheme';

import { LAYOUT, type Density } from './layout';
import { createDeferredOpen } from './deferredOpen';
import { showGhostTip } from './ghostTip';
import type { HelpRequest } from './gameService';
import { HintSheet } from './HintSheet';
import { MeaningSheet } from './MeaningSheet';
import { helperMessage, type AssistInput, type JustUsed } from './messages';
import { gameService } from './service';
import { shownGuessCount, useReveal } from './reveal';

interface GameHelperProps {
  height: number;
  lines: 1 | 2;
  density: Density;
  theme: Theme;
  reduced: boolean;
}

/**
 * Mino and a speech bubble. The message is derived from the rows that have finished
 * turning, so Mino never comments on a result the player has not seen yet.
 */
export function GameHelper({ height, lines, density, theme, reduced }: GameHelperProps) {
  const session = useGameStore((s) => s.session);
  const guesses = useGameStore((s) => s.game?.guesses);
  const mode = useGameStore((s) => s.game?.mode ?? 'practice');
  const maxAttempts = useGameStore((s) => s.game?.rules.maxAttempts ?? 0);
  const wordLength = useGameStore((s) => s.game?.rules.wordLength ?? 0);
  const realStatus = useGameStore((s) => (s.game ? getGameStatus(s.game) : 'playing'));
  const error = useGameStore((s) => s.feedback?.error);
  const missing = useGameStore((s) =>
    s.feedback?.error === 'INVALID_LENGTH' && s.game ? s.game.rules.wordLength - s.game.currentInput.length : 0,
  );
  const shown = useReveal((r) => shownGuessCount(r, session, guesses?.length ?? 0));
  const visible = (guesses ?? []).slice(0, shown);
  const status: GameStatus = shown < (guesses?.length ?? 0) ? 'playing' : realStatus;
  const m = useT();
  const interfaceLanguage = useLanguage();
  const game = useGameStore((s) => s.game);
  // Only what the player can see: guesses still turning are left out.
  const seen: GameState | null = game ? { ...game, guesses: visible } : null;
  const offers = !!game?.help && offersHelp(allowanceOf(game));
  const target = game?.target ?? '';
  const gameLanguage = game?.language ?? 'en';
  const withMeaning = offers && game !== null && allowanceOf(game).meaning > 0;
  // The meaning hint in the interface language (looked up once per answer; the data loads on first use).
  const meaning = useMemo(() => (withMeaning && target ? meaningHintFor(target, gameLanguage, interfaceLanguage) : null), [withMeaning, target, gameLanguage, interfaceLanguage]);
  // An opened hint is shown again as it was opened (its language and text), whatever the interface language is now.
  const opened: MeaningSource | undefined = game?.help?.events.find((e) => e.kind === 'meaning') as (MeaningSource & HelpEvent) | undefined;
  const openedHint = useMemo(
    () => (opened && target ? openedMeaningHint(meaningHintFor, target, gameLanguage, opened, interfaceLanguage) : null),
    [opened, target, gameLanguage, interfaceLanguage],
  );
  const hints = seen && offers ? helpStatus(seen, { meaningAvailable: meaning !== null }) : null;
  const assist = seen && offers ? assistFor(seen, hints?.available ?? 0) : undefined;
  // Faint letters seen for the first time: Mino explains them once, on that row.
  const ghostTipSeen = useSettings((s) => s.ghostTipSeen);
  const [ghostTipAt, setGhostTipAt] = useState<string | null>(null);
  const rowKey = `${session}:${visible.length}`;
  const ghostTip = showGhostTip({
    ghosts: !!seen?.help && ghostLetters(seen).some((l) => l !== null),
    playing: status === 'playing',
    startLetterOnly: visible.length === 0 && !seen?.help?.events.some((e) => e.kind === 'reveal' || e.kind === 'first_free'),
    seen: ghostTipSeen,
    shownAt: ghostTipAt,
    rowKey,
  });
  // Remember the row it is shown on (so it stays there), then mark it seen (saved with the settings).
  if (ghostTip && !ghostTipSeen && ghostTipAt !== rowKey) setGhostTipAt(rowKey);
  useEffect(() => {
    if (ghostTip && !ghostTipSeen) useSettings.getState().setGhostTipSeen(true);
  }, [ghostTip, ghostTipSeen]);
  const message = helperMessage({ mode, status, guesses: visible, maxAttempts, wordLength, error, missing, assist, ghostTip }, density, m);
  const [open, setOpen] = useState(false);
  const [meaningOpen, setMeaningOpen] = useState(false);
  const buttonRef = useRef<HostView>(null);
  const [deferred] = useState(createDeferredOpen);
  // Unmount, or another game on screen: a card still waiting to open is dropped.
  useEffect(() => deferred.cancel, [deferred, session]);
  const suggested: HelpRequest | null = message.suggest && hints ? suggestionFor(visible.length, hints) : null;
  // A game that ended (or another game opened) closes the list and the meaning card.
  if (open && (!hints || status !== 'playing')) setOpen(false);
  if (meaningOpen && (!hints?.meaning.opened || status !== 'playing')) setMeaningOpen(false);
  /**
   * The hints list closes first; the meaning card follows once it has gone (one sheet at a time),
   * only on the game it was asked for: back, a new game or a language switch meanwhile drops it.
   */
  const showMeaning = () => {
    setOpen(false);
    const asked = session;
    deferred.schedule(reduced ? 0 : 280, () => gameStore.getState().session === asked, () => setMeaningOpen(true));
  };
  const use = (kind: HelpRequest) => {
    const request = kind === 'meaning' && meaning ? { language: meaning.hint.language, version: meaning.version } : undefined;
    if (kind === 'meaning' && !request) return;
    const asked = session;
    gameService
      .useHelp(kind, request)
      .then((outcome) => {
        // A result for a game no longer on screen changes nothing here.
        if (outcome === 'busy' || gameStore.getState().session !== asked) return;
        if (kind === 'meaning' && outcome === 'applied') showMeaning();
        else setOpen(false);
      })
      .catch(() => setOpen(false));
  };

  useEffect(() => {
    AccessibilityInfo.announceForAccessibility(message.text);
  }, [message.text]);

  const p = theme.palette;
  const bubble = theme.scheme === 'dark' ? p.surface2 : p.bg2;
  const minoSize = Math.min(height + 4, 46);
  return (
    <View style={[styles.row, { height }]}>
      {hints ? (
        <Pressable onPress={() => setOpen(true)} accessibilityRole="button" accessibilityLabel={m.game.hints.minoA11y} hitSlop={4}>
          <MinoAnimated expression={message.expression} size={minoSize} scheme={theme.scheme} icon reactKey={message.text} reduced={reduced} />
        </Pressable>
      ) : (
        <MinoAnimated expression={message.expression} size={minoSize} scheme={theme.scheme} icon reactKey={message.text} reduced={reduced} />
      )}
      <View style={styles.bubbleWrap}>
        <View style={[styles.tail, { backgroundColor: bubble }]} />
        <View style={[styles.bubble, { backgroundColor: bubble }]} accessibilityLiveRegion="polite">
          <Text style={[styles.text, { color: p.text }]} numberOfLines={lines} maxFontSizeMultiplier={LAYOUT.maxHelperFontScale}>
            {message.text}
          </Text>
        </View>
      </View>
      {hints && (
        <Pressable
          ref={buttonRef}
          onPress={() => setOpen(true)}
          accessibilityRole="button"
          accessibilityLabel={m.game.hints.buttonA11y(hints.available, suggested !== null)}
          hitSlop={4}
          style={({ pressed }) => [
            styles.hintButton,
            suggested
              ? { backgroundColor: p.primary, boxShadow: `0px 2px 0px ${p.primaryEdge}` }
              : { backgroundColor: pressed ? p.line : p.surface, borderColor: p.primary, borderWidth: 1.5 },
          ]}
        >
          <BulbIcon size={16} color={suggested ? p.onPrimary : p.primary} />
          <Text style={[styles.hintLabel, { color: suggested ? p.onPrimary : p.text }]} numberOfLines={1} maxFontSizeMultiplier={LAYOUT.maxChromeFontScale}>
            {m.game.hints.button}
          </Text>
          <View style={[styles.count, { backgroundColor: suggested ? p.onPrimary : hints.available > 0 ? p.primary : p.lineStrong }]}>
            <Text style={[styles.countText, { color: suggested ? p.primary : hints.available > 0 ? p.onPrimary : p.text }]} maxFontSizeMultiplier={LAYOUT.maxChromeFontScale}>
              {hints.available}
            </Text>
          </View>
        </Pressable>
      )}
      {hints && (
        <HintSheet
          visible={open}
          theme={theme}
          status={hints}
          daily={mode === 'daily'}
          suggested={suggested}
          returnFocusRef={buttonRef}
          meaningPreview={meaning ? { kind: meaning.hint.kind, language: meaning.hint.language } : null}
          onUse={use}
          onShowMeaning={showMeaning}
          onClose={() => setOpen(false)}
        />
      )}
      {hints?.meaning.opened && (
        <MeaningSheet visible={meaningOpen} theme={theme} hint={openedHint?.hint ?? null} returnFocusRef={buttonRef} onClose={() => setMeaningOpen(false)} />
      )}
    </View>
  );
}

/**
 * Which hint Mino points at when it suggests one: after a first guess with no match, removing
 * letters; otherwise the meaning hint while it is unopened, then a reveal, a removal, the free first letter.
 */
function suggestionFor(guesses: number, h: HelpStatus): HelpRequest | null {
  if (guesses === 1 && h.eliminate.usable) return 'eliminate';
  if (h.meaning.usable && !h.meaning.opened) return 'meaning';
  if (h.reveal.usable) return 'reveal';
  if (h.eliminate.usable) return 'eliminate';
  return h.firstLetter.usable ? 'first_free' : null;
}

/** A help used since the last guess shown, as the board now shows it. */
function justUsedOf(game: GameState): JustUsed | null {
  const events = helpOf(game).events;
  const last: HelpEvent | undefined = events[events.length - 1];
  if (!last || last.kind === 'first' || last.attempt !== game.guesses.length) return null;
  if (last.kind === 'eliminate') return { kind: 'eliminate', letters: last.letters };
  if (last.kind === 'meaning') return { kind: 'meaning' };
  return { kind: last.kind, position: last.position, letter: game.target[last.position] ?? '' };
}

function assistFor(game: GameState, available: number): AssistInput {
  const events = helpOf(game).events;
  const first = events.find((e) => e.kind === 'first');
  return {
    firstLetter: first ? (game.target[0] ?? null) : null,
    known: knownPositions(game).size,
    available,
    justUsed: justUsedOf(game),
  };
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  bubbleWrap: { flex: 1, alignSelf: 'stretch', justifyContent: 'center' },
  bubble: { flex: 1, borderRadius: RADIUS.md, paddingHorizontal: 12, justifyContent: 'center' },
  // A small diamond half-hidden behind the bubble's left edge forms the tail pointing at Mino.
  tail: { position: 'absolute', left: -4, top: '50%', marginTop: -6, width: 12, height: 12, borderRadius: 2, transform: [{ rotate: '45deg' }] },
  text: { fontFamily: FONT.bodySemiBold, fontSize: 13, lineHeight: LAYOUT.helper.lineHeight },
  hintButton: { flexDirection: 'row', alignItems: 'center', gap: 4, borderRadius: 999, paddingLeft: 8, paddingRight: 4, minHeight: 36, alignSelf: 'center' },
  hintLabel: { fontFamily: FONT.displayBold, fontSize: 13 },
  count: { minWidth: 22, height: 22, borderRadius: 11, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 5 },
  countText: { fontFamily: FONT.displayBold, fontSize: 12 },
});
