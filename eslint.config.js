import js from '@eslint/js';
import globals from 'globals';
import reactHooks from 'eslint-plugin-react-hooks';
import reactRefresh from 'eslint-plugin-react-refresh';
import tseslint from 'typescript-eslint';

export default tseslint.config(
  {
    ignores: [
      'dist',
      'node_modules',
      'src-tauri/target',
      'src-tauri/gen',
      'coverage',
      'playwright-report',
      // Git-ignored agent scratch files and logs (CLAUDE.md "Two-machine workflow").
      '.agent-logs',
      // The SimLab 3D game's own source, linted by its own config (game/eslint.config.js).
      'game',
      // Claude Code's git worktrees: whole copies of the repository; linting 17 of them ran
      // `eslint .` out of memory on Máy A (27/11/2026).
      '.claude/worktrees',
    ],
  },
  {
    files: ['**/*.{ts,tsx}'],
    extends: [js.configs.recommended, ...tseslint.configs.strictTypeChecked],
    languageOptions: {
      ecmaVersion: 2022,
      globals: globals.browser,
      parserOptions: {
        projectService: true,
        tsconfigRootDir: import.meta.dirname,
      },
    },
    plugins: {
      'react-hooks': reactHooks,
      'react-refresh': reactRefresh,
    },
    rules: {
      ...reactHooks.configs.recommended.rules,
      'react-refresh/only-export-components': ['warn', { allowConstantExport: true }],
      '@typescript-eslint/restrict-template-expressions': ['error', { allowNumber: true }],
      '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_' }],
      // Scientific code must never silently coerce; keep this strict.
      eqeqeq: ['error', 'always'],
      // Added to strictTypeChecked in typescript-eslint 8.74 (strict presets change in minors): it
      // flags three.js's usual downcasts (a raycast hit's Object3D → Mesh, Material →
      // MeshPhysicalMaterial) and the tests' fake renderers. The code passed lint before the bump.
      '@typescript-eslint/no-unsafe-class-instance-assignment': 'off',
      'no-console': ['warn', { allow: ['warn', 'error'] }],
    },
  },
  {
    files: ['**/*.test.{ts,tsx}', 'tests/**/*.{ts,tsx}'],
    rules: {
      '@typescript-eslint/no-non-null-assertion': 'off',
    },
  },
);
