import js from '@eslint/js';
import globals from 'globals';

export default [
  {
    // Local scratch checkouts and files, and generated output
    ignores: ['tmp/**', '.build/**', 'coverage/**', '.worktrees/**', 'documentation/.vitepress/cache/**', 'documentation/.vitepress/dist/**']
  },
  js.configs.recommended,
  {
    languageOptions: {
      ecmaVersion: 2022,
      sourceType: 'module',
      globals: {
        ...globals.node,
        ...globals.jest
      }
    }
  },
  {
    files: ['**/*.cjs'],
    languageOptions: {
      sourceType: 'commonjs'
    }
  }
];
