import { FONT } from './tokens';

/** Only the weights the UI uses. Files and OFL licences: assets/fonts. */
export const FONT_ASSETS = {
  [FONT.display]: require('../../assets/fonts/Sora_600SemiBold.ttf'),
  [FONT.displayBold]: require('../../assets/fonts/Sora_700Bold.ttf'),
  [FONT.body]: require('../../assets/fonts/Inter_400Regular.ttf'),
  [FONT.bodyMedium]: require('../../assets/fonts/Inter_500Medium.ttf'),
  [FONT.bodySemiBold]: require('../../assets/fonts/Inter_600SemiBold.ttf'),
  [FONT.word]: require('../../assets/fonts/Fraunces_500Medium_Italic.ttf'),
} as const;
