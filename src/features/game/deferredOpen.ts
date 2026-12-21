/**
 * One delayed open at a time (the meaning card waits for the hints list to slide away). It opens
 * only if `stillValid` holds when the time comes: a game closed, replaced or switched meanwhile
 * never gets a card meant for another game. A new schedule replaces the pending one; cancel()
 * clears it (unmount).
 */
export function createDeferredOpen() {
  let timer: ReturnType<typeof setTimeout> | null = null;
  const cancel = (): void => {
    if (timer !== null) clearTimeout(timer);
    timer = null;
  };
  return {
    schedule(delay: number, stillValid: () => boolean, open: () => void): void {
      cancel();
      timer = setTimeout(() => {
        timer = null;
        if (stillValid()) open();
      }, delay);
    },
    cancel,
    pending: (): boolean => timer !== null,
  };
}
