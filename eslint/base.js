import js from '@eslint/js';
import comments from '@eslint-community/eslint-plugin-eslint-comments';
import stylistic from '@stylistic/eslint-plugin';
import importX from 'eslint-plugin-import-x';
import jsdoc from 'eslint-plugin-jsdoc';
import n from 'eslint-plugin-n';
import sonarjs from 'eslint-plugin-sonarjs';
import unicorn from 'eslint-plugin-unicorn';
import globals from 'globals';
import {
  APP_CONFIG_FILES,
  IS_ERROR,
  JS_FILES,
  SOURCE_FILES,
  TEST_FILES,
  THRESHOLDS,
  UNUSED_VARS_OPTIONS,
  USE_BEFORE_DEFINE_OPTIONS,
} from './shared.js';

const formatting = {
  '@stylistic/arrow-parens': IS_ERROR,
  '@stylistic/arrow-spacing': IS_ERROR,
  '@stylistic/brace-style': [IS_ERROR, '1tbs'],
  '@stylistic/comma-dangle': [IS_ERROR, 'always-multiline'],
  '@stylistic/comma-spacing': IS_ERROR,
  '@stylistic/comma-style': IS_ERROR,
  '@stylistic/computed-property-spacing': IS_ERROR,
  '@stylistic/dot-location': [IS_ERROR, 'property'],
  '@stylistic/eol-last': IS_ERROR,
  '@stylistic/function-call-spacing': IS_ERROR,
  '@stylistic/indent': [IS_ERROR, 2],
  '@stylistic/key-spacing': IS_ERROR,
  '@stylistic/keyword-spacing': IS_ERROR,
  '@stylistic/lines-between-class-members': [
    IS_ERROR,
    'always',
    {exceptAfterSingleLine: true},
  ],
  '@stylistic/new-parens': IS_ERROR,
  '@stylistic/newline-per-chained-call': [IS_ERROR, {ignoreChainWithDepth: 3}],
  '@stylistic/no-floating-decimal': IS_ERROR,
  '@stylistic/no-multiple-empty-lines': IS_ERROR,
  '@stylistic/no-trailing-spaces': IS_ERROR,
  '@stylistic/no-whitespace-before-property': IS_ERROR,
  '@stylistic/operator-linebreak': [IS_ERROR, 'after'],
  '@stylistic/quote-props': [IS_ERROR, 'as-needed'],
  '@stylistic/quotes': [
    IS_ERROR,
    'single',
    {avoidEscape: true},
  ],
  '@stylistic/rest-spread-spacing': IS_ERROR,
  '@stylistic/semi': [IS_ERROR, 'always'],
  '@stylistic/semi-spacing': IS_ERROR,
  '@stylistic/semi-style': IS_ERROR,
  '@stylistic/space-before-blocks': IS_ERROR,
  '@stylistic/space-before-function-paren': [IS_ERROR, 'never'],
  '@stylistic/space-in-parens': IS_ERROR,
  '@stylistic/space-infix-ops': IS_ERROR,
  '@stylistic/space-unary-ops': IS_ERROR,
  '@stylistic/spaced-comment': IS_ERROR,
  '@stylistic/switch-colon-spacing': IS_ERROR,
  '@stylistic/template-curly-spacing': IS_ERROR,
  '@stylistic/wrap-iife': IS_ERROR,
  '@stylistic/wrap-regex': IS_ERROR,
  '@stylistic/yield-star-spacing': IS_ERROR,
};

const MAX_FIVE_PER_LINE = {singleLine: {maxItems: 5}};

const densityAndLayout = {
  // ignoreStrings stays off: it exempts every line holding a string literal.
  '@stylistic/max-len': [IS_ERROR, {
    code: THRESHOLDS.maxLen,
    comments: THRESHOLDS.maxCommentLen,
    ignoreUrls: true,
  }],
  '@stylistic/max-statements-per-line': IS_ERROR,
  '@stylistic/multiline-ternary': [IS_ERROR, 'always-multiline'],
  // A list of six or more items may not sit on one line; call arguments and parameters are exempt.
  '@stylistic/list-style': [IS_ERROR, {
    singleLine: {spacing: 'never'},
    overrides: {
      '[]': MAX_FIVE_PER_LINE,
      '{}': MAX_FIVE_PER_LINE,
    },
  }],
  'arrow-body-style': [IS_ERROR, 'always'],
  curly: [IS_ERROR, 'all'],
  'one-var': [IS_ERROR, 'never'],
  'sonarjs/no-nested-conditional': IS_ERROR,
  'unicorn/prefer-switch': IS_ERROR,
};

const sizeAndStructure = {
  'max-depth': [IS_ERROR, THRESHOLDS.maxDepth],
  'max-lines': [IS_ERROR, {
    max: THRESHOLDS.maxLines,
    skipBlankLines: true,
    skipComments: true,
  }],
  'max-lines-per-function': [IS_ERROR, {
    max: THRESHOLDS.maxLinesPerFunction,
    skipBlankLines: true,
    skipComments: true,
  }],
  'max-nested-callbacks': [IS_ERROR, THRESHOLDS.maxNestedCallbacks],
  'max-params': [IS_ERROR, THRESHOLDS.maxParams],
  'sonarjs/cognitive-complexity': [IS_ERROR, THRESHOLDS.cognitiveComplexity],
  'sonarjs/no-duplicated-branches': IS_ERROR,
  'sonarjs/no-identical-functions': IS_ERROR,
  'import-x/no-cycle': IS_ERROR,
};

const correctness = {
  'array-callback-return': IS_ERROR,
  'consistent-this': IS_ERROR,
  'dot-notation': IS_ERROR,
  // x == null is the check for null and undefined.
  eqeqeq: [IS_ERROR, 'always', {null: 'ignore'}],
  'guard-for-in': IS_ERROR,
  // Component functions and query operators have capitalised names and are called without new.
  'new-cap': [IS_ERROR, {capIsNew: false}],
  'no-alert': IS_ERROR,
  'no-array-constructor': IS_ERROR,
  'no-console': IS_ERROR,
  'no-duplicate-imports': IS_ERROR,
  'no-eval': IS_ERROR,
  'no-extra-bind': IS_ERROR,
  'no-extra-label': IS_ERROR,
  'no-implicit-coercion': IS_ERROR,
  'no-implied-eval': IS_ERROR,
  'no-label-var': IS_ERROR,
  'no-lone-blocks': IS_ERROR,
  'no-lonely-if': IS_ERROR,
  'no-loop-func': IS_ERROR,
  'no-new': IS_ERROR,
  'no-new-wrappers': IS_ERROR,
  'no-param-reassign': IS_ERROR,
  'no-self-compare': IS_ERROR,
  'no-sequences': IS_ERROR,
  'no-template-curly-in-string': IS_ERROR,
  'no-undef-init': IS_ERROR,
  'no-unmodified-loop-condition': IS_ERROR,
  'no-unneeded-ternary': IS_ERROR,
  'no-unused-expressions': IS_ERROR,
  'no-unused-vars': [IS_ERROR, UNUSED_VARS_OPTIONS],
  'no-use-before-define': [IS_ERROR, USE_BEFORE_DEFINE_OPTIONS],
  'no-useless-call': IS_ERROR,
  'no-useless-computed-key': IS_ERROR,
  'no-useless-concat': IS_ERROR,
  'no-useless-constructor': IS_ERROR,
  'no-useless-rename': IS_ERROR,
  'no-useless-return': IS_ERROR,
  'no-var': IS_ERROR,
  'no-void': IS_ERROR,
  'object-shorthand': IS_ERROR,
  'operator-assignment': IS_ERROR,
  // A named function can be a constructor, and an arrow function cannot be called with new.
  'prefer-arrow-callback': [IS_ERROR, {allowNamedFunctions: true}],
  // One reassigned name keeps the whole destructuring let.
  'prefer-const': [IS_ERROR, {destructuring: 'all'}],
  'prefer-numeric-literals': IS_ERROR,
  'prefer-object-spread': IS_ERROR,
  'prefer-promise-reject-errors': IS_ERROR,
  'prefer-rest-params': IS_ERROR,
  'prefer-spread': IS_ERROR,
  'prefer-template': IS_ERROR,
  radix: IS_ERROR,
  'symbol-description': IS_ERROR,
  yoda: IS_ERROR,
};

const node = {
  'n/global-require': IS_ERROR,
  'n/handle-callback-err': IS_ERROR,
  'n/no-mixed-requires': IS_ERROR,
  'n/no-new-require': IS_ERROR,
  'n/no-process-env': IS_ERROR,
  'n/no-process-exit': IS_ERROR,
  'n/no-sync': IS_ERROR,
};

// These rules check a JSDoc block that exists. require-jsdoc and require-description are left out
// because whether a function needs a block is judged in review.
const jsdocShape = {
  'jsdoc/check-param-names': [IS_ERROR, {checkDestructured: false}],
  'jsdoc/informative-docs': IS_ERROR,
  'jsdoc/no-blank-blocks': IS_ERROR,
  'jsdoc/require-param': [IS_ERROR, {checkDestructured: false}],
};

const lintIntegrity = {
  '@eslint-community/eslint-comments/no-unlimited-disable': IS_ERROR,
  '@eslint-community/eslint-comments/require-description': IS_ERROR,
};

export default [
  {ignores: [
    '**/dist/**',
    '**/build/**',
    '**/coverage/**',
    '**/docs/**',
  ]},
  {
    linterOptions: {
      reportUnusedDisableDirectives: IS_ERROR,
      reportUnusedInlineConfigs: IS_ERROR,
    },
  },
  {...js.configs.recommended, files: SOURCE_FILES},
  {
    files: SOURCE_FILES,
    languageOptions: {
      ecmaVersion: 'latest',
      sourceType: 'module',
      globals: {...globals.node, ...globals.browser},
    },
    plugins: {
      '@eslint-community/eslint-comments': comments,
      '@stylistic': stylistic,
      'import-x': importX,
      jsdoc,
      n,
      sonarjs,
      unicorn,
    },
    rules: {
      ...formatting,
      ...densityAndLayout,
      ...sizeAndStructure,
      ...correctness,
      ...node,
      ...jsdocShape,
      ...lintIntegrity,
    },
  },
  {
    files: JS_FILES,
    rules: {'jsdoc/require-param-type': IS_ERROR},
  },
  {
    files: ['**/*.cjs'],
    languageOptions: {sourceType: 'commonjs'},
  },
  {
    files: APP_CONFIG_FILES,
    rules: {'n/no-process-env': 'off', 'n/no-process-exit': 'off'},
  },
  {
    files: TEST_FILES,
    rules: {
      'max-lines-per-function': 'off',
      'max-nested-callbacks': 'off',
      'n/no-process-env': 'off',
      'n/no-sync': 'off',
      'no-console': 'off',
      'no-unused-expressions': 'off',
    },
  },
];
