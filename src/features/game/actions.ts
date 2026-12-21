import { gameService } from './service';

export type { SubmitOutcome } from './gameService';

/**
 * Player input, shared by the on-screen and hardware keyboards. Letters and Delete are
 * never debounced (repeated letters and fast typing must all land); only Enter waits
 * while a row is being saved or turning, so one tap can never spend two guesses.
 */
export const typeLetter = (letter: string): void => gameService.typeLetter(letter);
export const deleteLetter = (): void => gameService.deleteLetter();
export const submitGuess = (reducedMotion: boolean) => gameService.submitGuess(reducedMotion);
