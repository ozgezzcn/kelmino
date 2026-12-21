import { ELIMINATE_PER_USE, helpAllowance, type GameDifficulty, type HelpAllowance } from './difficulty';
import { getGameStatus } from './engine';
import { evaluateGuess } from './evaluate';
import { isGameLanguage, languageProfile, type GameLanguage } from './language';
import type { GameState, LetterFeedback } from './types';

/**
 * Free helps: first letter, reveal a letter, eliminate letters, meaning hint.
 * Every help is an event in the order it was used; everything the player sees (ghost letters,
 * eliminated keys, what is left) is derived from the events and the guesses, so a saved game
 * restores exactly. Helps never change the guesses, the tries or the input being typed.
 *
 * Kinds: `first` — first letter given at the start; `first_free` — first letter shown on request
 * (Easy, 8–10 letters); `reveal` — one letter whose place was unknown; `eliminate` — up to three
 * letters that are not in the word; `meaning` — a meaning hint (its text is not stored: it is
 * looked up again for the game's own answer, so it can never belong to another word).
 *
 * One rule decides whether an event is legal (`helpEventAllowed`): the game uses it before a help
 * is spent and restore uses it to check saved events against the game as it was at the time.
 */
export type PositionHelpKind = 'first' | 'first_free' | 'reveal';
export type HelpKind = PositionHelpKind | 'eliminate' | 'meaning';

/** What a meaning hint was opened from: its language, the data edition, and the answer it belongs to. */
export interface MeaningSource {
  readonly language: GameLanguage;
  /** Learning data edition, e.g. "bi-1" or "learn-2" (letters, digits, dot and dash). */
  readonly version: string;
  /** answerTag(target): binds the event to its own answer, never to another word. */
  readonly answer: string;
}

export type HelpEvent =
  | { readonly kind: PositionHelpKind; readonly position: number; readonly attempt: number }
  | { readonly kind: 'eliminate'; readonly letters: readonly string[]; readonly attempt: number }
  | ({ readonly kind: 'meaning'; readonly attempt: number } & MeaningSource);

export interface GameHelp {
  readonly difficulty: GameDifficulty;
  /** Help rules the game was started under (0 = before helps existed). */
  readonly rulesVersion: number;
  readonly events: readonly HelpEvent[];
}

export const CLASSIC_HELP: GameHelp = { difficulty: 'classic', rulesVersion: 0, events: [] };

export const helpOf = (game: GameState): GameHelp => game.help ?? CLASSIC_HELP;

export const allowanceOf = (game: GameState): HelpAllowance => {
  const help = helpOf(game);
  return helpAllowance(help.difficulty, game.rules.wordLength, game.mode, help.rulesVersion);
};

const isPositionEvent = (e: HelpEvent): e is Extract<HelpEvent, { position: number }> =>
  e.kind === 'first' || e.kind === 'first_free' || e.kind === 'reveal';

/** Positions whose letter a help has shown (first letter, reveals). */
export function givenPositions(game: GameState): Set<number> {
  const out = new Set<number>();
  for (const e of helpOf(game).events) if (isPositionEvent(e)) out.add(e.position);
  return out;
}

/** Positions known to be right: given by a help or confirmed by a guess. */
export function knownPositions(game: GameState): Set<number> {
  const known = givenPositions(game);
  for (const g of game.guesses) g.feedback.forEach((f, i) => f === 'correct' && known.add(i));
  return known;
}

/** Letters removed by "eliminate", in the order they were removed. */
export function removedLetters(help: GameHelp | undefined): string[] {
  const out: string[] = [];
  for (const e of help?.events ?? []) if (e.kind === 'eliminate') out.push(...e.letters);
  return out;
}

export const eliminatedLetters = (game: GameState): string[] => removedLetters(game.help);

/** Letters that already appeared in a submitted guess. */
export function triedLetters(game: GameState): Set<string> {
  const out = new Set<string>();
  for (const g of game.guesses) for (const c of g.word) out.add(c);
  return out;
}

/**
 * Letters the player already knows the place of, per position (null elsewhere). Shown faintly in
 * the row being typed; they are never part of the input.
 */
export function ghostLetters(game: GameState): (string | null)[] {
  const ghosts: (string | null)[] = Array.from({ length: game.rules.wordLength }, () => null);
  for (const p of givenPositions(game)) ghosts[p] = game.target[p] ?? null;
  for (const g of game.guesses) g.feedback.forEach((f, i) => {
    if (f === 'correct') ghosts[i] = g.word[i] ?? null;
  });
  return ghosts;
}

/** Hints the player chose (the first letter an Easy game starts with is not one). */
export const chosenHelps = (game: GameState): number => helpOf(game).events.filter((e) => e.kind !== 'first').length;

export const usedOf = (game: GameState, kind: 'reveal' | 'eliminate' | 'first_free' | 'meaning'): number =>
  helpOf(game).events.filter((e) => e.kind === kind).length;

/**
 * Why a help cannot be used now (`block`), or why fewer uses than are left can be used (`limit`):
 * none-left — all used; last-letter — a reveal never shows the last unknown letter; few-letters —
 * fewer letters are left to remove than the uses left would take; nothing-to-remove — no letter is
 * left to remove; no-meaning — this word has no safe meaning hint; finished — the game is over.
 */
export type HelpBlock = 'none-left' | 'last-letter' | 'few-letters' | 'nothing-to-remove' | 'no-meaning' | 'finished' | 'known';

export interface HelpOption {
  /** Uses left in the allowance. */
  readonly left: number;
  /** Uses that can really be made from here (never more than `left`). */
  readonly uses: number;
  readonly usable: boolean;
  readonly block: HelpBlock | null;
  /** Set when `uses` < `left` although the help is usable now. */
  readonly limit: HelpBlock | null;
}

export interface HelpStatus {
  readonly allowance: HelpAllowance;
  readonly reveal: HelpOption;
  /** `count`: how many letters the next use removes (fewer than three near the end). */
  readonly eliminate: HelpOption & { readonly count: number };
  /** `opened`: already used; the hint can be shown again for free. */
  readonly meaning: HelpOption & { readonly opened: boolean };
  /** Easy 8–10 letters only, while the first letter is still unknown. */
  readonly firstLetter: { readonly offered: boolean; readonly usable: boolean };
  /** Uses still possible right now: the number on the Hints button. One use lowers it by one. */
  readonly available: number;
  readonly used: number;
}

/** What helpStatus needs to know beyond the game: whether this answer has a safe meaning hint. */
export interface HelpContext {
  readonly meaningAvailable?: boolean;
}

/** Positions a reveal may choose: unknown ones. */
export function revealablePositions(game: GameState): number[] {
  const known = knownPositions(game);
  return Array.from({ length: game.rules.wordLength }, (_, i) => i).filter((i) => !known.has(i));
}

/** Letters an elimination may remove: not in the word, not tried, not removed, not known. */
export function eliminableLetters(game: GameState): string[] {
  const inWord = new Set(game.target);
  const tried = triedLetters(game);
  const gone = new Set(eliminatedLetters(game));
  return languageProfile(game.language).alphabet.filter((l) => !inWord.has(l) && !tried.has(l) && !gone.has(l));
}

/** The free first letter is still on offer (Easy 8–10 letters, not used, first letter unknown). */
function firstLetterOffered(game: GameState): boolean {
  return allowanceOf(game).firstLetter === 'optional' && usedOf(game, 'first_free') === 0 && !knownPositions(game).has(0);
}

export function helpStatus(game: GameState, context: HelpContext = {}): HelpStatus {
  const allowance = allowanceOf(game);
  const playing = getGameStatus(game) === 'playing';
  const revealLeft = Math.max(0, allowance.reveal - usedOf(game, 'reveal'));
  const elimLeft = Math.max(0, allowance.eliminate - usedOf(game, 'eliminate'));
  const meaningLeft = Math.max(0, allowance.meaning - usedOf(game, 'meaning'));
  // Position helps (the free first letter and reveals) share the unknown positions, and the last
  // unknown letter is never shown: together they can show at most (unknown − 1) more letters.
  const unknown = revealablePositions(game).length;
  const positionBudget = Math.max(0, unknown - 1);
  const eliminable = eliminableLetters(game).length;
  const offered = firstLetterOffered(game);
  const firstUses = offered && positionBudget > 0 ? 1 : 0;
  // Together the position helps can show min(budget, reveals left + free first letter). While the
  // free first letter is offered a reveal picks another position (there is always one), so using
  // either lowers that total by exactly one.
  const positions = Math.min(positionBudget, revealLeft + firstUses);
  const elimUses = Math.min(elimLeft, Math.ceil(eliminable / ELIMINATE_PER_USE));
  const meaningPossible = context.meaningAvailable === true;
  const option = (left: number, uses: number, impossible: HelpBlock, limit: HelpBlock): HelpOption => {
    const block: HelpBlock | null = !playing ? 'finished' : left === 0 ? 'none-left' : uses === 0 ? impossible : null;
    return { left, uses: block === null ? uses : 0, usable: block === null, block, limit: block === null && uses < left ? limit : null };
  };
  const revealUses = Math.min(revealLeft, positionBudget);
  const reveal = option(revealLeft, revealUses, 'last-letter', 'last-letter');
  // Shares the last showable letter with the free first letter: say so, the count shows it once.
  const sharedLimit = reveal.usable && firstUses > 0 && revealLeft + firstUses > positionBudget ? 'last-letter' : reveal.limit;
  const eliminate = { ...option(elimLeft, elimUses, 'nothing-to-remove', 'few-letters'), count: Math.min(ELIMINATE_PER_USE, eliminable) };
  const meaning = { ...option(meaningLeft, meaningPossible ? meaningLeft : 0, 'no-meaning', 'no-meaning'), opened: usedOf(game, 'meaning') > 0 };
  const firstLetter = { offered, usable: offered && playing && positionBudget > 0 };
  const available = playing ? positions + eliminate.uses + meaning.uses : 0;
  const used = chosenHelps(game);
  return { allowance, reveal: { ...reveal, limit: sharedLimit }, eliminate, meaning, firstLetter, available, used };
}

/** Small deterministic hash: the same game state always reveals the same position. */
function hash(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

const attemptOf = (game: GameState) => game.guesses.length;

/** The first letter given at the start of an Easy game of up to seven letters. */
export const initialHelpEvents = (difficulty: GameDifficulty, wordLength: number): HelpEvent[] =>
  helpAllowance(difficulty, wordLength).firstLetter === 'auto' ? [{ kind: 'first', position: 0, attempt: 0 }] : [];

/** Plans are checked with the same rule restore uses: a plan is never an event restore would refuse. */
const allowed = (game: GameState, e: HelpEvent | null): HelpEvent | null => (e && helpEventAllowed(game, e) ? e : null);

/** The free first letter (Easy, 8–10 letters); null when it is not offered right now. */
export function planFirstLetter(game: GameState): HelpEvent | null {
  return allowed(game, { kind: 'first_free', position: 0, attempt: attemptOf(game) });
}

/**
 * A reveal of one unknown position; null when none is left or only one unknown remains. On a
 * daily before the first guess it shows the first letter. While the free first letter is offered
 * it picks another position, so the free letter is never used up by a reveal.
 */
export function planReveal(game: GameState): HelpEvent | null {
  if (!helpStatus(game).reveal.usable) return null;
  const unknown = revealablePositions(game);
  if (game.mode === 'daily' && game.guesses.length === 0 && unknown.includes(0)) return allowed(game, { kind: 'reveal', position: 0, attempt: 0 });
  const open = firstLetterOffered(game) && unknown.length > 1 ? unknown.filter((p) => p !== 0) : unknown;
  const position = open[hash(`${game.target}|${helpOf(game).events.length}|${game.guesses.length}`) % open.length] ?? open[0];
  return position === undefined ? null : allowed(game, { kind: 'reveal', position, attempt: attemptOf(game) });
}

/** Short tag of an answer (FNV-1a, 8 hex digits): a meaning event belongs to this answer only. */
export const answerTag = (target: string): string => hash(target.normalize('NFC')).toString(16).padStart(8, '0');

/** A meaning hint for the game's answer, opened from `language` data of edition `version`. */
export function planMeaning(game: GameState, source: { language: GameLanguage; version: string }, context: HelpContext): HelpEvent | null {
  if (!helpStatus(game, context).meaning.usable) return null;
  return allowed(game, { kind: 'meaning', language: source.language, version: source.version, answer: answerTag(game.target), attempt: attemptOf(game) });
}

const sameFeedback = (a: readonly LetterFeedback[], b: readonly LetterFeedback[]) => a.every((f, i) => f === b[i]);

/**
 * Answers that still fit everything on screen: every guess's colours, the given letters and the
 * eliminated letters. Uses only what the player has been shown.
 */
export function remainingCandidates(game: GameState, answers: readonly string[]): string[] {
  // Plain loops: this runs over a whole answer list each time a letter is eliminated.
  const positions = [...givenPositions(game)];
  const letters = positions.map((p) => game.target[p]);
  const gone = eliminatedLetters(game);
  const n = game.rules.wordLength;
  const out: string[] = [];
  outer: for (const w of answers) {
    if (w.length !== n) continue;
    for (let i = 0; i < positions.length; i++) if (w[positions[i]!] !== letters[i]) continue outer;
    for (const l of gone) if (w.includes(l)) continue outer;
    for (const g of game.guesses) if (!sameFeedback(evaluateGuess(w, g.word), g.feedback)) continue outer;
    out.push(w);
  }
  return out;
}

/** How many answers contain each letter; computed once per answer list. */
const letterCountCache = new WeakMap<readonly string[], ReadonlyMap<string, number>>();
function letterCounts(answers: readonly string[]): ReadonlyMap<string, number> {
  let counts = letterCountCache.get(answers);
  if (!counts) {
    const map = new Map<string, number>();
    for (const w of answers) for (const l of new Set(w)) map.set(l, (map.get(l) ?? 0) + 1);
    letterCountCache.set(answers, map);
    counts = map;
  }
  return counts;
}

/**
 * Up to three letters to eliminate, chosen to teach the most: letters that appear in many of the
 * answers still possible (so removing them really narrows the search), then letters common in the
 * answer list overall (so the result is never just Q, X and Z), then alphabet order. Letters in the
 * word, letters already tried and letters already removed are never chosen. `answers`: the answer
 * list of this length (the whole list, not the difficulty pool).
 */
export function planEliminate(game: GameState, answers: readonly string[]): HelpEvent | null {
  if (!helpStatus(game).eliminate.usable) return null;
  answers = answers.length > 0 ? answers : [game.target];
  const choices = eliminableLetters(game);
  const candidates = remainingCandidates(game, answers);
  const inCandidates = new Map<string, number>();
  for (const w of candidates) for (const l of new Set(w)) inCandidates.set(l, (inCandidates.get(l) ?? 0) + 1);
  const overall = letterCounts(answers);
  const order = new Map(languageProfile(game.language).alphabet.map((l, i) => [l, i]));
  const ranked = [...choices].sort(
    (a, b) =>
      (inCandidates.get(b) ?? 0) - (inCandidates.get(a) ?? 0) ||
      (overall.get(b) ?? 0) - (overall.get(a) ?? 0) ||
      (order.get(a) ?? 0) - (order.get(b) ?? 0),
  );
  const letters = ranked.slice(0, ELIMINATE_PER_USE);
  return letters.length === 0 ? null : allowed(game, { kind: 'eliminate', letters, attempt: attemptOf(game) });
}

/** The game with one more help applied (the caller has checked it is allowed). */
export function withHelp(game: GameState, event: HelpEvent): GameState {
  const help = helpOf(game);
  return { ...game, help: { ...help, events: [...help.events, event] } };
}

const VERSION_PATTERN = /^[A-Za-z0-9][A-Za-z0-9.-]{0,23}$/;

/**
 * THE rule for one help event, judged against `game` exactly as it was when the event is (or was)
 * used: the guesses made before it and the helps before it. The game asks it before a help is
 * spent; restore asks it for every saved event. It checks: the game is still being played; the
 * event belongs to this try; the level, mode and help rules allow the kind and the use is within
 * the allowance; a revealed position is unknown and never the last unknown one; removed letters
 * are not in the word, not tried, not removed before, at most three, all different; a meaning
 * event belongs to this answer.
 */
export function helpEventAllowed(game: GameState, e: HelpEvent): boolean {
  if (getGameStatus(game) !== 'playing') return false;
  if (!Number.isInteger(e.attempt) || e.attempt !== game.guesses.length) return false;
  const a = allowanceOf(game);
  const n = game.rules.wordLength;
  if (isPositionEvent(e)) {
    if (!Number.isInteger(e.position) || e.position < 0 || e.position >= n) return false;
    const unknown = revealablePositions(game);
    if (!unknown.includes(e.position)) return false;
    if (e.kind === 'first') return a.firstLetter === 'auto' && e.position === 0 && e.attempt === 0 && helpOf(game).events.length === 0;
    // The last unknown letter is never shown: that would hand over the whole word.
    if (unknown.length < 2) return false;
    if (e.kind === 'first_free') return a.firstLetter === 'optional' && e.position === 0 && usedOf(game, 'first_free') === 0;
    if (usedOf(game, 'reveal') >= a.reveal) return false;
    // The daily's reveal before the first guess is the first letter.
    return !(game.mode === 'daily' && game.guesses.length === 0 && e.position !== 0);
  }
  if (e.kind === 'eliminate') {
    if (usedOf(game, 'eliminate') >= a.eliminate) return false;
    if (!Array.isArray(e.letters) || e.letters.length < 1 || e.letters.length > ELIMINATE_PER_USE) return false;
    if (new Set(e.letters).size !== e.letters.length) return false;
    const removable = new Set(eliminableLetters(game));
    return e.letters.every((l) => removable.has(l));
  }
  if (e.kind === 'meaning') {
    return (
      usedOf(game, 'meaning') < a.meaning &&
      isGameLanguage(e.language) &&
      typeof e.version === 'string' &&
      VERSION_PATTERN.test(e.version) &&
      e.answer === answerTag(game.target)
    );
  }
  return false;
}

/**
 * Checks saved help events against the game and the rules it was played under, in order, each
 * against the game as it was when it was used (the guesses before it, the helps before it), with
 * the same rule the game uses (helpEventAllowed). Tries never go backwards. Events are kept up to
 * the first one that does not fit: a damaged tail is dropped, never the game or its guesses.
 */
export function validHelpPrefix(game: GameState, events: readonly HelpEvent[]): { events: HelpEvent[]; dropped: number } {
  let state: GameState = { ...game, guesses: [], help: { ...helpOf(game), events: [] } };
  const kept: HelpEvent[] = [];
  let lastAttempt = 0;
  for (const e of events) {
    if (!Number.isInteger(e.attempt) || e.attempt < lastAttempt || e.attempt > game.guesses.length) break;
    const then: GameState = { ...state, guesses: game.guesses.slice(0, e.attempt) };
    if (!helpEventAllowed(then, e)) break;
    kept.push(e);
    state = withHelp(state, e);
    lastAttempt = e.attempt;
  }
  return { events: kept, dropped: events.length - kept.length };
}

/** Storage form of an event's details (at most 64 characters). */
export function helpPayload(e: HelpEvent): string {
  if (e.kind === 'eliminate') return e.letters.join(',');
  if (e.kind === 'meaning') return `${e.language}|${e.version}|${e.answer}`;
  return String(e.position);
}

/** Event from its stored kind, try index and details; null when malformed. */
export function helpEventFrom(kind: unknown, attempt: unknown, payload: unknown): HelpEvent | null {
  if (typeof attempt !== 'number' || !Number.isInteger(attempt) || typeof payload !== 'string') return null;
  if (kind === 'eliminate') {
    const letters = payload.split(',').filter(Boolean);
    return letters.length > 0 ? { kind, letters, attempt } : null;
  }
  if (kind === 'first' || kind === 'first_free' || kind === 'reveal') {
    if (!/^\d{1,2}$/.test(payload)) return null;
    return { kind, position: Number(payload), attempt };
  }
  if (kind === 'meaning') {
    const [language, version, answer, ...rest] = payload.split('|');
    if (rest.length > 0 || !isGameLanguage(language) || !version || !VERSION_PATTERN.test(version) || !answer || !/^[0-9a-f]{8}$/.test(answer)) return null;
    return { kind, language, version, answer, attempt };
  }
  return null;
}
