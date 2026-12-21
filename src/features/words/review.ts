import type { LearningStatus, SavedWord } from '@/persistence/wordsRepository';

const REVIEW_SIZE = 10;

/**
 * Words for one review session: only words with a definition (meaning practice needs a
 * meaning), each at most once. Words still being learnt come first, then the ones seen
 * longest ago; mastered words only fill the remaining places.
 */
export function buildReviewQueue(words: readonly SavedWord[], hasDefinition: (word: string) => boolean, size = REVIEW_SIZE): string[] {
  const rank: Record<LearningStatus, number> = { learning: 0, saved: 1, mastered: 2 };
  const seen = new Set<string>();
  return words
    .filter((w) => hasDefinition(w.word))
    .slice()
    .sort(
      (a, b) =>
        rank[a.status] - rank[b.status] ||
        (a.lastReviewedAtUtc ?? '').localeCompare(b.lastReviewedAtUtc ?? '') ||
        a.savedAtUtc.localeCompare(b.savedAtUtc),
    )
    .filter((w) => (seen.has(w.word) ? false : (seen.add(w.word), true)))
    .slice(0, size)
    .map((w) => w.word);
}

export type ReviewAnswer = 'still-learning' | 'got-it';

/** "Got it" marks the word mastered; "Still learning" keeps it in learning. */
export function statusAfter(answer: ReviewAnswer): LearningStatus {
  return answer === 'got-it' ? 'mastered' : 'learning';
}

export interface ReviewSession {
  readonly queue: readonly string[];
  readonly index: number;
  readonly revealed: boolean;
  readonly answers: Readonly<Record<string, ReviewAnswer>>;
}

export function startReview(queue: readonly string[]): ReviewSession {
  return { queue, index: 0, revealed: false, answers: {} };
}

export function revealCard(s: ReviewSession): ReviewSession {
  return s.index < s.queue.length ? { ...s, revealed: true } : s;
}

/** Records the answer for the current card (once) and moves on. */
export function answerCard(s: ReviewSession, answer: ReviewAnswer): ReviewSession {
  const word = s.queue[s.index];
  if (!word || word in s.answers) return s;
  return { ...s, answers: { ...s.answers, [word]: answer }, index: s.index + 1, revealed: false };
}

/** Next word without answering: nothing is recorded for this card. */
export function skipCard(s: ReviewSession): ReviewSession {
  return s.index < s.queue.length ? { ...s, index: s.index + 1, revealed: false } : s;
}

export const isReviewDone = (s: ReviewSession) => s.index >= s.queue.length;
export const currentCard = (s: ReviewSession): string | null => s.queue[s.index] ?? null;
