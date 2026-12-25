import react from '@eslint-react/eslint-plugin';
import {jsxRules} from './jsx.js';
import {
  IS_ERROR,
  JSX_FILES,
  SOURCE_FILES,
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

export default [
  // JSX layout and accessibility rules (shared with the jsx preset).
  ...jsxRules,
  // Hook and component rules apply to all source files: custom hooks live in .js and .ts files.
  {...react.configs.recommended, files: SOURCE_FILES},
  {
    // Raised from warn so the editor shows the severity CI enforces under --max-warnings 0.
    files: SOURCE_FILES,
    rules: {
      '@eslint-react/no-array-index-key': IS_ERROR,
      '@eslint-react/exhaustive-deps': IS_ERROR,
      '@eslint-react/web-api-no-leaked-event-listener': IS_ERROR,
    },
  },
  {
    files: JSX_FILES,
    rules: {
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
