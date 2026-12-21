import react from '@eslint-react/eslint-plugin';
import jsxA11y from 'eslint-plugin-jsx-a11y-x';
import {
  IS_ERROR,
  JSX_FILES,
  TSX_FILES,
} from './shared.js';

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
  '@stylistic/jsx-child-element-spacing': IS_ERROR,
  '@stylistic/jsx-quotes': [IS_ERROR, 'prefer-double'],
  // line-aligned, because the default aligns with the opening tag and then loops with indent under autofix.
  '@stylistic/jsx-closing-bracket-location': [IS_ERROR, 'line-aligned'],
  '@stylistic/jsx-closing-tag-location': [IS_ERROR, 'line-aligned'],
  '@stylistic/jsx-curly-brace-presence': IS_ERROR,
  '@stylistic/jsx-curly-spacing': IS_ERROR,
  '@stylistic/jsx-equals-spacing': IS_ERROR,
  '@stylistic/jsx-first-prop-new-line': [IS_ERROR, 'multiline'],
  '@stylistic/jsx-max-props-per-line': [IS_ERROR, {maximum: 1, when: 'multiline'}],
  '@stylistic/jsx-one-expression-per-line': [IS_ERROR, {allow: 'single-child'}],
  '@stylistic/jsx-self-closing-comp': IS_ERROR,
  '@stylistic/jsx-tag-spacing': IS_ERROR,
  '@stylistic/jsx-wrap-multilines': IS_ERROR,
};

export default [
  {...react.configs.recommended, files: JSX_FILES},
  {...jsxA11y.configs.recommended, files: JSX_FILES},
  {
    files: JSX_FILES,
    rules: {
      ...jsxLayout,
      // Raised from warn so the editor shows the severity CI enforces under --max-warnings 0.
      '@eslint-react/no-array-index-key': IS_ERROR,
      '@eslint-react/exhaustive-deps': IS_ERROR,
      '@eslint-react/web-api-no-leaked-event-listener': IS_ERROR,
      'no-restricted-syntax': [IS_ERROR, ...domRestrictedSyntax],
    },
  },
  {
    files: TSX_FILES,
    rules: {
      // Requires type information; runs on .tsx only, where projectService (from the typescript
      // preset) provides it. Never add this to the JSX_FILES block: it crashes without projectService.
      '@eslint-react/no-leaked-conditional-rendering': IS_ERROR,
    },
  },
];
