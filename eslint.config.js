import base from './eslint/base.js';

export default [
  ...base,
  // test/.tmp holds fixture consumer projects for cli.test.js; they may contain deliberately
  // broken eslint.config.js files that crash flat-config lookup when ESLint walks parent dirs.
  {ignores: ['test/.tmp/**']},
  {
    // The codestyle command is a short-lived CLI: synchronous IO keeps its tool order and exit codes
    // simple, and console output is its interface.
    files: ['bin/**', 'lib/**'],
    rules: {'n/no-sync': 'off', 'no-console': 'off'},
  },
];
