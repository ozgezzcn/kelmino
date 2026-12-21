import type { OpenResult } from './gameService';

export interface NextGameApi {
  resumePractice(): Promise<OpenResult>;
  startPractice(wordLength: number): Promise<OpenResult>;
}

/**
 * The result screen's "next game" button. A practice game in progress is continued, never
 * replaced (also one started meanwhile elsewhere); otherwise a new one of the same length starts.
 * `failed` means nothing opened: the result stays on screen, and it was saved before the reveal.
 */
export async function openNextFromResult(api: NextGameApi, next: { continuePractice: boolean; wordLength: number }): Promise<'ok' | 'failed'> {
  try {
    let outcome = next.continuePractice ? await api.resumePractice() : await api.startPractice(next.wordLength);
    if (next.continuePractice && outcome === 'unavailable') outcome = await api.startPractice(next.wordLength);
    else if (!next.continuePractice && outcome === 'needs-choice') outcome = await api.resumePractice();
    // "stale": the player switched language meanwhile; the other screen is already shown.
    return outcome === 'opened' || outcome === 'stale' ? 'ok' : 'failed';
  } catch {
    return 'failed';
  }
}
