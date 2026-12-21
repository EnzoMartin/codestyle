import assert from 'node:assert/strict';
import {mkdtempSync, rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {describe, it} from 'node:test';
import {ESLint} from 'eslint';
import base from '../eslint/base.js';
import react from '../eslint/react.js';
import {THRESHOLDS} from '../eslint/shared.js';
import typescript from '../eslint/typescript.js';
import {writeProject} from './project.js';

/**
 * Lint one in-memory file with the given presets, as a consumer's config would apply them.
 * @param {Array} presets - flat-config arrays, spread in order
 * @param {string} code
 * @param {string} filePath - relative path; decides which preset blocks apply
 * @returns {Promise<Object>} the single ESLint result
 */
async function lint(presets, code, filePath) {
  const eslint = new ESLint({overrideConfigFile: true, overrideConfig: presets.flat()});
  const [result] = await eslint.lintText(code, {filePath});
  return result;
}

/**
 * Build a function with exactly `ifs` decision points (complexity = ifs + 1).
 * @param {number} ifs
 */
function makeComplexFn(ifs) {
  const body = Array.from({length: ifs}, (_, i) => `  if (n === ${i}) {\n    return ${i};\n  }`).join('\n');
  return `export function f(n) {\n${body}\n  return -1;\n}\n`;
}

/**
 * Lint a TypeScript source file in a temp project, cleaning up whether lint succeeds or throws.
 * The project gets a default tsconfig.json (strict, nodenext, includes src/); pass any additional
 * files via sources.
 * @param {Object} sources - relative path to file contents, merged after the default tsconfig
 * @param {string} file - relative path of the file to lint
 * @returns {Promise<Object>} the single ESLint result
 */
async function lintTsProject(sources, file) {
  const dir = writeProject(mkdtempSync(join(tmpdir(), 'codestyle-ts-')), {
    'tsconfig.json': JSON.stringify({compilerOptions: {strict: true, module: 'nodenext'}, include: ['src']}),
    ...sources,
  });
  try {
    const eslint = new ESLint({cwd: dir, overrideConfigFile: true, overrideConfig: [base, typescript].flat()});
    const [result] = await eslint.lintFiles([file]);
    return result;
  } finally {
    rmSync(dir, {recursive: true, force: true});
  }
}

/**
 * Assert that the ESLint result includes at least one message from the given rule.
 * @param {Object} result - ESLint lint result
 * @param {string} ruleId
 */
function assertReports(result, ruleId) {
  const ruleIds = result.messages.map((m) => m.ruleId);
  assert.ok(
    ruleIds.includes(ruleId),
    `expected ${ruleId}, got: ${JSON.stringify(ruleIds)}`,
  );
}

describe('preset decisions', () => {
  describe('positive controls', () => {
    it('base preset: clean JS file reports no messages', async() => {
      const result = await lint([base], `/**
 * Greet the given person.
 * @param {string} name - the recipient
 * @returns {string} the greeting message
 */
export function greet(name) {
  if (name) {
    return \`Hello, \${name}\`;
  }
  return 'Hello, world';
}

/**
 * Capitalize the first letter of a string.
 * @param {string} text - the input word
 * @returns {string} the capitalized result
 */
export function capitalize(text) {
  return text.charAt(0).toUpperCase() + text.slice(1);
}
`, 'src/app.js');
      assert.deepEqual(result.messages, []);
      assert.deepEqual(result.usedDeprecatedRules, []);
    });

    it('react preset: clean JSX file reports no messages', async() => {
      const result = await lint([base, react], `export function Greeting() {
  return (
    <div className="greeting">
      <span>Hello</span>
    </div>
  );
}
`, 'src/View.jsx');
      assert.deepEqual(result.messages, []);
      assert.deepEqual(result.usedDeprecatedRules, []);
    });

    it('typescript preset: clean TS file reports no messages', {timeout: 60_000}, async() => {
      const result = await lintTsProject({
        'src/ok.ts': `/**
 * Capitalize the first character of the input.
 * @param text - the source string
 * @returns the capitalized result
 */
export function capitalize(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}
`,
      }, 'src/ok.ts');
      assert.deepEqual(result.messages, []);
      assert.deepEqual(result.usedDeprecatedRules, []);
    });
  });

  it('max-len fires on a string-containing line above the threshold', async() => {
    // A string on the line does not exempt it; ignoreStrings is off.
    // Mutation 1 (2026-12-21): add ignoreStrings: true to @stylistic/max-len in eslint/base.js.
    // ℹ tests 12
    // ℹ pass 11
    // ℹ fail 1
    // ✖ failing tests:
    // ✖ max-len fires on a string-containing line above the threshold (10.458ms)
    //   AssertionError [ERR_ASSERTION]: expected @stylistic/max-len, got: []
    const longStr = 'a'.repeat(104);
    const result = await lint([base], `export const longLine = '${longStr}';\n`, 'src/app.js');
    assertReports(result, '@stylistic/max-len');
  });

  describe('complexity threshold is the shipped value', () => {
    it('a function at THRESHOLDS.complexity decision points reports complexity', async() => {
      const result = await lint([base], makeComplexFn(THRESHOLDS.complexity), 'src/app.js');
      assertReports(result, 'complexity');
    });

    it('a function below THRESHOLDS.complexity decision points passes', async() => {
      const result = await lint([base], makeComplexFn(THRESHOLDS.complexity - 1), 'src/app.js');
      const complexityMessages = result.messages.filter((m) => m.ruleId === 'complexity');
      assert.equal(complexityMessages.length, 0);
    });
  });

  it('process.env fires in source but not in config files', async() => {
    // The positive (fires in src/app.js) and negative (silent in src/config.js) are in the same it,
    // so a wiring failure in either direction is visible.
    const code = 'export const x = process.env.X;\n';
    const srcResult = await lint([base], code, 'src/app.js');
    const cfgResult = await lint([base], code, 'src/config.js');
    const srcIds = srcResult.messages.map((m) => m.ruleId);
    const cfgIds = cfgResult.messages.map((m) => m.ruleId);
    assert.ok(
      srcIds.includes('n/no-process-env'),
      `src: expected n/no-process-env, got: ${JSON.stringify(srcIds)}`,
    );
    assert.equal(cfgIds.filter((id) => id === 'n/no-process-env').length, 0);
  });

  describe('destructured params with checkDestructured: false', () => {
    it('a destructured param documented as one object passes jsdoc checks', async() => {
      // Mutation 3 (2026-12-21): set checkDestructured: true on jsdoc/check-param-names in eslint/base.js.
      // ℹ tests 12
      // ℹ pass 11
      // ℹ fail 1
      // ✖ failing tests:
      // ✖ a destructured param documented as one object passes jsdoc checks (7.4439ms)
      //   AssertionError [ERR_ASSERTION]: Expected values to be strictly equal:
      //   actual: 2, expected: 0
      const result = await lint([base], `/**
 * Render the user card.
 * @param {Object} props - component configuration
 */
export function View({a, b}) {
  return a + b;
}
`, 'src/app.js');
      const jsdocMessages = result.messages.filter(
        (m) => m.ruleId === 'jsdoc/check-param-names' || m.ruleId === 'jsdoc/require-param',
      );
      assert.equal(jsdocMessages.length, 0);
    });

    it('a named param with mismatched JSDoc name reports jsdoc/check-param-names', async() => {
      const result = await lint([base], `/**
 * Process an input value.
 * @param {string} other - the item
 * @returns {string} the result
 */
export function f(name) {
  return name;
}
`, 'src/app.js');
      assertReports(result, 'jsdoc/check-param-names');
    });
  });

  it('single-quoted JSX attribute reports jsx-quotes', async() => {
    const result = await lint(
      [base, react],
      "export function Bad() { return <div className='x' />; }\n",
      'src/View.jsx',
    );
    assertReports(result, '@stylistic/jsx-quotes');
  });

  it('a JSX conditional does not crash ESLint under the react preset', async() => {
    // no-leaked-conditional-rendering requires type information and must not be in the react preset's
    // JSX block, which runs on plain JS/JSX files without projectService.
    // Mutation 4 (2026-12-21): add '@eslint-react/no-leaked-conditional-rendering': 'error' to the
    // rules block of eslint/react.js (the JSX block, not the TSX block).
    // ℹ tests 13
    // ℹ pass 12
    // ℹ fail 1
    // ✖ failing tests:
    // ✖ a JSX conditional does not crash ESLint under the react preset (4.9875ms)
    const result = await lint(
      [base, react],
      'export function View({flag}) { return (<div>{flag && <b/>}</div>); }\n',
      'src/View.jsx',
    );
    const fatalMessages = result.messages.filter((m) => m.fatal);
    assert.equal(fatalMessages.length, 0, `expected no fatal ESLint crash, got: ${JSON.stringify(fatalMessages)}`);
  });

  it('document.createElement in JSX reports no-restricted-syntax', async() => {
    // Mutation 2 (2026-12-21): remove ...domRestrictedSyntax from eslint/react.js.
    // ℹ tests 12
    // ℹ pass 11
    // ℹ fail 1
    // ✖ failing tests:
    // ✖ document.createElement in JSX reports no-restricted-syntax (6.7904ms)
    //   AssertionError [ERR_ASSERTION]: expected no-restricted-syntax, got: []
    const result = await lint([base, react], `export function mount() {
  const el = document.createElement('div');
  return el;
}
`, 'src/View.jsx');
    assertReports(result, 'no-restricted-syntax');
  });

  it('TypeScript JSDoc types report jsdoc/no-types, not jsdoc/require-param-type', {timeout: 60_000}, async() => {
    const result = await lintTsProject({
      'src/typed.ts': `/**
 * Echo the name back.
 * @param {string} name - the input
 * @returns the name unchanged
 */
export function typed(name: string): string {
  return name;
}
`,
    }, 'src/typed.ts');
    const ruleIds = result.messages.map((m) => m.ruleId);
    assert.ok(
      ruleIds.includes('jsdoc/no-types'),
      `expected jsdoc/no-types, got: ${JSON.stringify(ruleIds)}`,
    );
    assert.equal(ruleIds.filter((id) => id === 'jsdoc/require-param-type').length, 0);
  });
});
