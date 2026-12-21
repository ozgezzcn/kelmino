import { useReducedMotion } from 'react-native-reanimated';

import { useSettings } from '@/store/settingsStore';

/** System Reduce Motion, or the in-app switch: either one turns decorative motion off. */
export function useReduceMotion(): boolean {
  const system = useReducedMotion();
  const app = useSettings((s) => s.reduceMotion);
  return system || app;
}
