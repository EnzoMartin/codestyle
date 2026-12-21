// Internal to the presets; not exported from the package.

// The severity of every rule the presets enforce, so each rule row reads as its name and options.
export const IS_ERROR = 'error';

export const THRESHOLDS = {
  complexity: 17, // ruff: max-complexity
  maxDepth: 4,
  maxLines: 542,
  maxLinesPerFunction: 50,
  maxNestedCallbacks: 5,
  maxParams: 3, // ruff: max-args
  cognitiveComplexity: 15,
  maxLen: 116, // ruff: line-length
};

const JS_EXTENSIONS = 'js,mjs,cjs,jsx';
const TS_EXTENSIONS = 'ts,mts,cts,tsx';
const ALL_EXTENSIONS = `${JS_EXTENSIONS},${TS_EXTENSIONS}`;

export const JS_FILES = [`**/*.{${JS_EXTENSIONS}}`];
export const TS_FILES = [`**/*.{${TS_EXTENSIONS}}`];
export const JSX_FILES = ['**/*.{jsx,tsx}'];
export const TSX_FILES = ['**/*.tsx'];
export const SOURCE_FILES = [...JS_FILES, ...TS_FILES];

export const TEST_FILES = [
  'test/**',
  'tests/**',
  `**/*.test.{${ALL_EXTENSIONS}}`,
];
// Matches files named config.<ext>; does not match eslint.config.js.
export const APP_CONFIG_FILES = [`**/config.{${ALL_EXTENSIONS}}`];

export const UNUSED_VARS_OPTIONS = {
  caughtErrors: 'none',
  varsIgnorePattern: '^_',
  argsIgnorePattern: '^_',
};
