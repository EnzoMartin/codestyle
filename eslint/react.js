import react from '@eslint-react/eslint-plugin';
import stylistic from '@stylistic/eslint-plugin';
import jsxA11y from 'eslint-plugin-jsx-a11y-x';
import {JSX_FILES, TSX_FILES} from './shared.js';

// Spread this into any later no-restricted-syntax entry for the same files: a later entry replaces it.
export const domRestrictedSyntax = [
  {
    selector: 'CallExpression[callee.object.name=\'document\'][callee.property.name=\'createElement\']',
    message: 'Render elements with JSX; imperative DOM bypasses React. A library mount point takes an inline ' +
      'disable with its reason.',
  },
  {
    selector: 'AssignmentExpression[left.property.name=\'innerHTML\']',
    message: 'Assigning innerHTML bypasses React and escaping. Render JSX instead.',
  },
];

const jsxLayout = {
  '@stylistic/jsx-child-element-spacing': 'error',
  '@stylistic/jsx-quotes': ['error', 'prefer-double'],
  '@stylistic/jsx-closing-bracket-location': 'error',
  '@stylistic/jsx-closing-tag-location': 'error',
  '@stylistic/jsx-curly-brace-presence': 'error',
  '@stylistic/jsx-curly-spacing': 'error',
  '@stylistic/jsx-equals-spacing': 'error',
  '@stylistic/jsx-first-prop-new-line': ['error', 'multiline'],
  '@stylistic/jsx-indent-props': ['error', 2],
  '@stylistic/jsx-max-props-per-line': ['error', {maximum: 1, when: 'multiline'}],
  '@stylistic/jsx-one-expression-per-line': ['error', {allow: 'single-child'}],
  '@stylistic/jsx-self-closing-comp': 'error',
  '@stylistic/jsx-tag-spacing': 'error',
  '@stylistic/jsx-wrap-multilines': 'error',
};

export default [
  {...react.configs.recommended, files: JSX_FILES},
  {...jsxA11y.configs.recommended, files: JSX_FILES},
  {
    files: JSX_FILES,
    languageOptions: {parserOptions: {ecmaFeatures: {jsx: true}}},
    plugins: {'@stylistic': stylistic},
    rules: {
      ...jsxLayout,
      // Raised from warn so the editor shows the severity CI enforces under --max-warnings 0.
      '@eslint-react/no-array-index-key': 'error',
      '@eslint-react/exhaustive-deps': 'error',
      '@eslint-react/web-api-no-leaked-event-listener': 'error',
      'no-restricted-syntax': ['error', ...domRestrictedSyntax],
    },
  },
  {
    files: TSX_FILES,
    plugins: {'@eslint-react': react},
    rules: {
      // Requires type information; runs on .tsx only, where projectService (from the typescript
      // preset) provides it. Never add this to the JSX_FILES block: it crashes without projectService.
      '@eslint-react/no-leaked-conditional-rendering': 'error',
    },
  },
];
