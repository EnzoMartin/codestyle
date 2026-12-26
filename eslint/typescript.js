// This preset must follow base: it turns off core rules that base enables, and it uses the jsdoc
// plugin that base registers.
import tseslint from 'typescript-eslint';
import {
  IS_ERROR,
  TEST_FILES,
  TS_FILES,
  UNUSED_VARS_OPTIONS,
  USE_BEFORE_DEFINE_OPTIONS,
} from './shared.js';

export default [
  ...tseslint.configs.recommendedTypeChecked.map((config) => {
    return {...config, files: TS_FILES};
  }),
  {
    files: TEST_FILES,
    rules: {
      '@typescript-eslint/no-unused-expressions': 'off',
      '@typescript-eslint/require-await': 'off',
    },
  },
  {
    files: TS_FILES,
    languageOptions: {parserOptions: {projectService: true}},
    rules: {
      'jsdoc/no-types': IS_ERROR,
      '@typescript-eslint/no-unused-vars': [IS_ERROR, UNUSED_VARS_OPTIONS],
      'no-use-before-define': 'off',
      '@typescript-eslint/no-use-before-define': [IS_ERROR, USE_BEFORE_DEFINE_OPTIONS],
    },
  },
];
