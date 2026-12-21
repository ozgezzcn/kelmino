// https://docs.expo.dev/guides/using-eslint/
const { defineConfig } = require('eslint/config');
const expoConfig = require('eslint-config-expo/flat');

module.exports = defineConfig([
  expoConfig,
  { ignores: ['dist/*', 'coverage/*', 'e2e-results/*', '.expo/*', '.cache/*'] },
  {
    // The development word fixture is for tests only; the app must run on the production lists.
    files: ['src/**/*.{ts,tsx}'],
    ignores: ['src/**/*.test.{ts,tsx}', 'src/game/**/*.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          paths: [{ name: '@/data/devWordList', message: 'Test fixture only.' }],
          patterns: [{ group: ['**/persistence/testing/*', '@/persistence/testing/*', '**/data/testing/*', '@/data/testing/*'], message: 'Test-only helpers.' }],
        },
      ],
    },
  },
  {
    // Screens and components never talk to SQLite: storage goes through the game service.
    files: ['src/app/**/*.tsx', 'src/components/**/*.tsx', 'src/features/**/*.tsx'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          paths: [{ name: '@/data/devWordList', message: 'Test fixture only.' }],
          patterns: [
            { group: ['expo-sqlite', 'expo-sqlite/*'], message: 'Use the game service.' },
            { group: ['@/persistence/*'], allowTypeImports: true, message: 'Use the game service (type imports are fine).' },
          ],
        },
      ],
    },
  },
  // Effects must list what they read (e.g. the game language on screens that stay mounted).
  { rules: { 'import/no-cycle': 'error', 'react-hooks/exhaustive-deps': 'error' } },
  {
    // Data builds, their tests and the web E2E run on Node; the tests run under Jest.
    files: ['scripts/**/*.{js,mjs}'],
    languageOptions: {
      globals: { __dirname: 'readonly', Buffer: 'readonly', process: 'readonly', describe: 'readonly', it: 'readonly', expect: 'readonly' },
    },
  },
  {
    // The game engine is pure TypeScript: no React, React Native, Expo or app-layer imports.
    files: ['src/game/**/*.ts'],
    ignores: ['src/game/**/*.test.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        { patterns: ['react', 'react-*', 'react-native*', 'expo*', '@expo/*', 'zustand*', '@/*'] },
      ],
    },
  },
]);
