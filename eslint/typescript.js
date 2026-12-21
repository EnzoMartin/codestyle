// This preset must follow base in every consumer config: it references jsdoc rules that the
// jsdoc plugin registered by base provides.
import tseslint from 'typescript-eslint';
import {TS_FILES, UNUSED_VARS_OPTIONS} from './shared.js';

export default [
  ...tseslint.configs.recommendedTypeChecked.map((config) => ({...config, files: TS_FILES})),
  {
    files: TS_FILES,
    languageOptions: {parserOptions: {projectService: true}},
    rules: {
      'jsdoc/no-types': 'error',
      '@typescript-eslint/no-unused-vars': ['error', UNUSED_VARS_OPTIONS],
      'no-use-before-define': 'off',
      '@typescript-eslint/no-use-before-define': 'error',
    },
  },
];
