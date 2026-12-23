import js from '@eslint/js';
import globals from 'globals';
import tseslint from 'typescript-eslint';

export default tseslint.config(
  {
    ignores: [
      '**/dist/**',
      '**/node_modules/**',
      '**/build/**',
      '**/storybook-static/**',
      '**/*.d.ts',
      'apps/frontend/src/components/ui/upstream/assistant-ui/**',
      'apps/frontend/src/applications/admin/routeTree.gen.ts',
      // Protected verbatim upstream shadcn skill showcase/scripts
      '.agents/skills/shadcn/**',
    ],
  },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    languageOptions: {
      globals: {
        ...globals.node,
        ...globals.browser,
      },
    },
    rules: {
      '@typescript-eslint/no-explicit-any': 'error',
      '@typescript-eslint/no-unused-vars': [
        'error',
        { argsIgnorePattern: '^_', varsIgnorePattern: '^_' },
      ],
    },
  },
  {
    files: ['apps/frontend/src/components/ui/upstream/motion-primitives/*.{ts,tsx}'],
    ignores: ['**/*.stories.*', '**/*.test.*'],
    rules: {
      '@typescript-eslint/no-explicit-any': 'off',
    },
  },
);
