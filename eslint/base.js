import js from '@eslint/js';
import comments from '@eslint-community/eslint-plugin-eslint-comments';
import stylistic from '@stylistic/eslint-plugin';
import importX from 'eslint-plugin-import-x';
import jsdoc from 'eslint-plugin-jsdoc';
import n from 'eslint-plugin-n';
import sonarjs from 'eslint-plugin-sonarjs';
import unicorn from 'eslint-plugin-unicorn';
import globals from 'globals';
import {CONFIG_FILES, JS_FILES, SOURCE_FILES, TEST_FILES, THRESHOLDS, UNUSED_VARS_OPTIONS} from './shared.js';

const portedFormatting = {
  '@stylistic/arrow-parens': 'error',
  '@stylistic/arrow-spacing': 'error',
  '@stylistic/brace-style': ['error', '1tbs'],
  '@stylistic/comma-dangle': ['error', 'always-multiline'],
  '@stylistic/comma-spacing': 'error',
  '@stylistic/comma-style': 'error',
  '@stylistic/computed-property-spacing': 'error',
  '@stylistic/dot-location': ['error', 'property'],
  '@stylistic/eol-last': 'error',
  '@stylistic/function-call-spacing': 'error',
  '@stylistic/indent': ['error', 2, {SwitchCase: 1}],
  '@stylistic/key-spacing': 'error',
  '@stylistic/keyword-spacing': 'error',
  '@stylistic/lines-between-class-members': ['error', 'always', {exceptAfterSingleLine: true}],
  '@stylistic/list-style': ['error', {singleLine: {spacing: 'never'}}],
  '@stylistic/new-parens': 'error',
  '@stylistic/newline-per-chained-call': ['error', {ignoreChainWithDepth: 3}],
  '@stylistic/no-confusing-arrow': 'error',
  '@stylistic/no-extra-parens': ['error', 'all', {
    ignoreJSX: 'multi-line',
    returnAssign: false,
    nestedBinaryExpressions: false,
  }],
  '@stylistic/no-floating-decimal': 'error',
  '@stylistic/no-multiple-empty-lines': 'error',
  '@stylistic/no-trailing-spaces': 'error',
  '@stylistic/no-whitespace-before-property': 'error',
  '@stylistic/one-var-declaration-per-line': 'error',
  '@stylistic/operator-linebreak': ['error', 'after'],
  '@stylistic/quote-props': ['error', 'as-needed'],
  '@stylistic/quotes': ['error', 'single', {avoidEscape: true}],
  '@stylistic/rest-spread-spacing': 'error',
  '@stylistic/semi': ['error', 'always', {omitLastInOneLineBlock: false}],
  '@stylistic/semi-spacing': 'error',
  '@stylistic/semi-style': 'error',
  '@stylistic/space-before-blocks': 'error',
  '@stylistic/space-before-function-paren': ['error', 'never'],
  '@stylistic/space-in-parens': 'error',
  '@stylistic/space-infix-ops': 'error',
  '@stylistic/space-unary-ops': 'error',
  '@stylistic/spaced-comment': 'error',
  '@stylistic/switch-colon-spacing': 'error',
  '@stylistic/template-curly-spacing': 'error',
  '@stylistic/wrap-iife': 'error',
  '@stylistic/wrap-regex': 'error',
  '@stylistic/yield-star-spacing': 'error',
};

const densityAndLayout = {
  // ignoreStrings stays off: it exempts every line holding a string literal.
  '@stylistic/max-len': ['error', {code: THRESHOLDS.maxLen, ignoreUrls: true}],
  '@stylistic/max-statements-per-line': ['error', {max: 1}],
  '@stylistic/multiline-ternary': ['error', 'always-multiline'],
  curly: ['error', 'all'],
  'one-var': ['error', 'never'],
  'no-nested-ternary': 'error',
  'sonarjs/no-nested-conditional': 'error',
  'unicorn/prefer-switch': ['error', {minimumCases: 3}],
};

const sizeAndStructure = {
  complexity: ['error', THRESHOLDS.complexity],
  'max-depth': ['error', THRESHOLDS.maxDepth],
  'max-lines': ['error', {max: THRESHOLDS.maxLines, skipBlankLines: true, skipComments: true}],
  'max-lines-per-function': ['error', {
    max: THRESHOLDS.maxLinesPerFunction,
    skipBlankLines: true,
    skipComments: true,
  }],
  'max-nested-callbacks': ['error', THRESHOLDS.maxNestedCallbacks],
  'max-params': ['error', THRESHOLDS.maxParams],
  'sonarjs/cognitive-complexity': ['error', THRESHOLDS.cognitiveComplexity],
  'sonarjs/no-duplicated-branches': 'error',
  'sonarjs/no-identical-functions': 'error',
  'import-x/no-cycle': 'error',
};

const portedCorrectness = {
  'array-callback-return': 'error',
  'class-methods-use-this': 'error',
  'consistent-this': 'error',
  'dot-notation': 'error',
  eqeqeq: 'error',
  'guard-for-in': 'error',
  'new-cap': 'error',
  'no-alert': 'warn',
  'no-array-constructor': 'error',
  'no-console': 'warn',
  'no-duplicate-imports': 'error',
  'no-else-return': 'error',
  'no-eq-null': 'error',
  'no-eval': 'error',
  'no-extra-bind': 'error',
  'no-extra-label': 'error',
  'no-implicit-coercion': 'error',
  'no-implied-eval': 'error',
  'no-label-var': 'error',
  'no-lone-blocks': 'error',
  'no-lonely-if': 'error',
  'no-loop-func': 'error',
  'no-negated-condition': 'error',
  'no-new': 'error',
  'no-new-wrappers': 'error',
  'no-param-reassign': 'error',
  'no-self-compare': 'error',
  'no-sequences': 'error',
  'no-template-curly-in-string': 'error',
  'no-undef-init': 'error',
  'no-undefined': 'error',
  'no-unmodified-loop-condition': 'error',
  'no-unneeded-ternary': 'error',
  'no-unused-expressions': 'error',
  'no-unused-vars': ['error', UNUSED_VARS_OPTIONS],
  'no-use-before-define': 'error',
  'no-useless-call': 'error',
  'no-useless-computed-key': 'error',
  'no-useless-concat': 'error',
  'no-useless-constructor': 'error',
  'no-useless-rename': 'error',
  'no-useless-return': 'error',
  'no-var': 'error',
  'no-void': 'error',
  'object-shorthand': 'error',
  'operator-assignment': 'error',
  'prefer-arrow-callback': 'error',
  'prefer-const': 'error',
  'prefer-numeric-literals': 'error',
  'prefer-object-spread': 'error',
  'prefer-promise-reject-errors': 'error',
  'prefer-rest-params': 'error',
  'prefer-spread': 'error',
  'prefer-template': 'error',
  'preserve-caught-error': 'error',
  radix: 'error',
  'require-await': 'error',
  'symbol-description': 'error',
  yoda: 'error',
};

const node = {
  'n/global-require': 'error',
  'n/handle-callback-err': 'error',
  'n/no-mixed-requires': 'error',
  'n/no-new-require': 'error',
  'n/no-process-env': 'error',
  'n/no-process-exit': 'error',
  'n/no-sync': 'error',
};

// The mechanical half of the JSDoc rule. Whether a function needs a block is judged in review.
const jsdocShape = {
  'jsdoc/check-param-names': ['error', {checkDestructured: false}],
  'jsdoc/informative-docs': 'error',
  'jsdoc/no-blank-blocks': ['error', {enableFixer: false}],
  'jsdoc/require-param': ['error', {checkDestructured: false}],
};

const lintIntegrity = {
  '@eslint-community/eslint-comments/no-unlimited-disable': 'error',
  '@eslint-community/eslint-comments/require-description': 'error',
};

export default [
  {ignores: ['**/dist/**', '**/build/**', '**/coverage/**']},
  {linterOptions: {reportUnusedDisableDirectives: 'error', reportUnusedInlineConfigs: 'error'}},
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
      ...portedFormatting,
      ...densityAndLayout,
      ...sizeAndStructure,
      ...portedCorrectness,
      ...node,
      ...jsdocShape,
      ...lintIntegrity,
    },
  },
  {files: JS_FILES, rules: {'jsdoc/require-param-type': 'error'}},
  {files: ['**/*.cjs'], languageOptions: {sourceType: 'commonjs'}},
  {files: CONFIG_FILES, rules: {'n/no-process-env': 'off', 'n/no-process-exit': 'off'}},
  {
    files: TEST_FILES,
    rules: {
      'max-lines-per-function': 'off',
      'max-nested-callbacks': 'off',
      'n/no-process-env': 'off',
      'n/no-sync': 'off',
      'no-unused-expressions': 'off',
    },
  },
];
