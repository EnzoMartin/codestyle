// Internal to the presets; not exported from the package.

// The severity of every rule the presets enforce, so each rule row reads as its name and options.
export const IS_ERROR = 'error';

// Cognitive complexity and file length are set to catch outliers. Cyclomatic complexity is not checked:
// it flags mostly the same functions as cognitive complexity.
export const THRESHOLDS = {
  maxDepth: 4,
  maxLines: 1750,
  maxLinesPerFunction: 75,
  maxNestedCallbacks: 5,
  maxParams: 5, // ruff: max-args
  cognitiveComplexity: 125,
  maxLen: 150, // ruff: max-line-length
  maxCommentLen: 200,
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
  '**/test/**',
  '**/tests/**',
  `**/*.test.{${ALL_EXTENSIONS}}`,
];
// Matches files named config.<ext>; does not match eslint.config.js.
export const APP_CONFIG_FILES = [`**/config.{${ALL_EXTENSIONS}}`];

// A function declaration is hoisted, so its place in the file does not matter.
export const USE_BEFORE_DEFINE_OPTIONS = {functions: false};

export const UNUSED_VARS_OPTIONS = {
  caughtErrors: 'none',
  varsIgnorePattern: '^_',
  argsIgnorePattern: '^_',
};
