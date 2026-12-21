import js from '@eslint/js';
import globals from 'globals';

export default [
  {
    ignores: [
      'dist/',
      'out/',
      'results/',
      'static/vendor/',
      'node_modules/',
    ],
  },
  js.configs.recommended,
  {
    files: ['src/**/*.js'],
    languageOptions: {
      globals: {
        ...globals.browser,
        __COLLECTOR__: 'readonly',
      },
    },
  },
  {
    files: ['build.mjs', 'eslint.config.js', 'scripts/**', 'tests/**'],
    languageOptions: {
      globals: globals.node,
    },
  },
  {
    languageOptions: {
      sourceType: 'module',
      ecmaVersion: 'latest',
    },
  },
];