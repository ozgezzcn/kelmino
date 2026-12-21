import { useEffect, useState } from 'react';
import { AppState } from 'react-native';

import { msUntilNextUtcMidnight } from '@/game/dates';

/**
 * Milliseconds to the next UTC midnight, recomputed from the real clock on every tick
 * (aligned to the next whole second) and on return to the foreground, so it never
 * drifts and intervals never pile up. Reads only the clock: no storage writes.
 * With `enabled` false (screen not focused, app in background) no timer runs at all.
 */
export function useUtcCountdown(onMidnight?: () => void, enabled = true): number {
  const [ms, setMs] = useState(() => msUntilNextUtcMidnight(new Date()));
  useEffect(() => {
    if (!enabled) return;
    let timer: ReturnType<typeof setTimeout> | null = null;
    let lastDay = Math.floor(Date.now() / 86_400_000);
    const tick = () => {
      if (timer) clearTimeout(timer);
      const now = new Date();
      setMs(msUntilNextUtcMidnight(now));
      const day = Math.floor(now.getTime() / 86_400_000);
      if (day !== lastDay) {
        lastDay = day;
        onMidnight?.();
      }
      timer = setTimeout(tick, 1000 - (now.getTime() % 1000) + 5);
    };
    tick();
    const sub = AppState.addEventListener('change', (state) => state === 'active' && tick());
    return () => {
      if (timer) clearTimeout(timer);
      sub.remove();
    };
  }, [onMidnight, enabled]);
  return ms;
}
