// https://docs.expo.dev/guides/using-eslint/
const { defineConfig } = require('eslint/config');
const expoConfig = require('eslint-config-expo/flat');

// TypeScript's ESNext lib types these and Vitest runs them on Node, so a call passes
// both and then throws on the phone.
const HERMES = 'Missing from the Hermes VM in React Native 0.88, so it throws on the phone:';
const MISSING_FROM_HERMES = [
  // No `object`, so it matches every receiver.
  { property: 'toSorted', message: `${HERMES} use [...array].sort().` },
  { object: 'Array', property: 'fromAsync', message: `${HERMES} use Promise.all() or for await.` },
  { object: 'Map', property: 'groupBy', message: `${HERMES} build the Map in a loop.` },
  { object: 'Promise', property: 'try', message: `${HERMES} use an async function.` },
];

module.exports = defineConfig([
  expoConfig,
  // eslint-plugin-react finds the React version ("detect") through context.getFilename(),
  // which ESLint 10 removed: without the version here every react/* rule crashes.
  { settings: { react: { version: require('react/package.json').version } } },
  {
    ignores: ['dist/*', 'android/*', 'ios/*', '.expo/*', 'supabase/**', 'expo-env.d.ts'],
  },
  {
    files: ['src/**/*.ts', 'src/**/*.tsx'],
    rules: {
      'no-restricted-properties': ['error', ...MISSING_FROM_HERMES],
      'no-restricted-imports': [
        'error',
        { patterns: [{ group: ['../*'], message: 'Import from another folder through @/.' }] },
      ],
    },
  },
  {
    files: ['src/**/*.ts', 'src/**/*.tsx'],
    ignores: ['src/constants/**'],
    rules: {
      'no-restricted-syntax': [
        'error',
        {
          selector: 'Literal[value=/^(#([0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$|(rgb|hsl)a?[(])/i]',
          message: 'Colours come from the tokens in src/constants/theme.ts.',
        },
      ],
    },
  },
  {
    files: ['**/*.ts', '**/*.tsx'],
    languageOptions: {
      parserOptions: {
        projectService: true,
        tsconfigRootDir: __dirname,
      },
    },
    rules: {
      // Type-aware checks that catch real async/control-flow bugs without forcing
      // style churn. `void somePromise()` remains the explicit fire-and-forget
      // escape hatch for native APIs and telemetry.
      '@typescript-eslint/await-thenable': 'error',
      '@typescript-eslint/no-floating-promises': [
        'error',
        { ignoreVoid: true, ignoreIIFE: true },
      ],
      '@typescript-eslint/no-for-in-array': 'error',
      '@typescript-eslint/no-misused-promises': [
        'error',
        { checksVoidReturn: false },
      ],
      // `tsc` already proves every `Namespace.member` exists. The import plugin
      // re-derives it from a dependency's compiled JS and decides "is this an ES
      // module?" with a line-start regex — SDK 58's Expo packages emit
      // `* */ export var …`, so it skips the file and reports real exports
      // (`Notifications.AndroidImportance`) as missing.
      'import/namespace': 'off',
    },
  },
]);
