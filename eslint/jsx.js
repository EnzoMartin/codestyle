import jsxA11y from 'eslint-plugin-jsx-a11y-x';
import {IS_ERROR, JSX_FILES} from './shared.js';

// jsx-one-expression-per-line and jsx-closing-tag-location are absent: their autofix moves text to
// the end of a line, where JSX drops its trailing space, so the page loses visible spaces.
const jsxLayout = {
  '@stylistic/jsx-child-element-spacing': IS_ERROR,
  '@stylistic/jsx-quotes': [IS_ERROR, 'prefer-double'],
  // line-aligned, because the default aligns with the opening tag and then loops with indent under autofix.
  '@stylistic/jsx-closing-bracket-location': [IS_ERROR, 'line-aligned'],
  '@stylistic/jsx-curly-brace-presence': IS_ERROR,
  '@stylistic/jsx-curly-spacing': IS_ERROR,
  '@stylistic/jsx-equals-spacing': IS_ERROR,
  '@stylistic/jsx-first-prop-new-line': [IS_ERROR, 'multiline'],
  '@stylistic/jsx-max-props-per-line': [IS_ERROR, {maximum: 1, when: 'multiline'}],
  '@stylistic/jsx-self-closing-comp': IS_ERROR,
  '@stylistic/jsx-tag-spacing': IS_ERROR,
  '@stylistic/jsx-wrap-multilines': IS_ERROR,
};

// The rules without the factory names: React compiles JSX to its own imports.
export const jsxRules = [
  {...jsxA11y.configs.recommended, files: JSX_FILES},
  {
    files: JSX_FILES,
    rules: jsxLayout,
  },
];

export default [
  ...jsxRules,
  {
    // Without React, the bundler injects the JSX factory.
    files: JSX_FILES,
    languageOptions: {globals: {h: 'readonly', Fragment: 'readonly'}},
  },
];
