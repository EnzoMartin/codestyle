import assert from 'node:assert/strict';
import {
  mkdirSync,
  mkdtempSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import {tmpdir} from 'node:os';
import {dirname, join} from 'node:path';
import {describe, it} from 'node:test';
import {ESLint} from 'eslint';
import base from '../eslint/base.js';
import react from '../eslint/react.js';
import {THRESHOLDS} from '../eslint/shared.js';
import typescript from '../eslint/typescript.js';

/**
 * Write a project's files under dir.
 * @param {string} dir
 * @param {Object} files - relative path to content
 * @returns {string} dir
 */
function writeProject(dir, files) {
  for (const [path, content] of Object.entries(files)) {
    mkdirSync(dirname(join(dir, path)), {recursive: true});
    writeFileSync(join(dir, path), content);
  }
  return dir;
}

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
 * Lint one in-memory file with autofixing enabled.
 * @param {Array} presets - flat-config arrays, spread in order
 * @param {string} code
 * @param {string} filePath - relative path; decides which preset blocks apply
 * @returns {Promise<Object>} the single ESLint result
 */
async function lintFixed(presets, code, filePath) {
  const eslint = new ESLint({
    overrideConfigFile: true,
    overrideConfig: presets.flat(),
    fix: true,
  });
  const [result] = await eslint.lintText(code, {filePath});
  return result;
}

/**
 * Build a function with exactly `ifs` decision points (complexity = ifs + 1).
 * @param {number} ifs
 */
function makeComplexFn(ifs) {
  const branches = Array.from({length: ifs}, (_, i) => [
    `  if (n === ${i}) {`,
    `    return ${i};`,
    '  }',
  ].join('\n')).join('\n');
  return [
    'export function f(n) {',
    branches,
    '  return -1;',
    '}',
    '',
  ].join('\n');
}

/**
 * Lint a TypeScript source file in a temp project, cleaning up whether lint succeeds or throws.
 * The project gets a default tsconfig.json (strict, nodenext, includes src/); pass any additional
 * files via sources.
 * @param {Object} sources - relative path to file contents, merged after the default tsconfig
 * @param {string} file - relative path of the file to lint
 * @param {Array} [presets] - flat-config arrays; defaults to base+typescript
 * @returns {Promise<Object>} the single ESLint result
 */
async function lintTsProject(sources, file, presets = [base, typescript]) {
  const dir = writeProject(mkdtempSync(join(tmpdir(), 'codestyle-ts-')), {
    'tsconfig.json': JSON.stringify({compilerOptions: {strict: true, module: 'nodenext'}, include: ['src']}),
    ...sources,
  });
  try {
    const eslint = new ESLint({
      cwd: dir,
      overrideConfigFile: true,
      overrideConfig: presets.flat(),
    });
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

/**
 * Assert that the ESLint result includes no messages from any of the given rules.
 * @param {Object} result - ESLint lint result
 * @param {...string} ruleIds
 */
function assertNotReports(result, ...ruleIds) {
  const reported = result.messages.map((m) => m.ruleId);
  for (const ruleId of ruleIds) {
    assert.ok(
      !reported.includes(ruleId),
      `expected no ${ruleId}, got: ${JSON.stringify(reported)}`,
    );
  }
}

describe('preset decisions', () => {
  describe('positive controls', () => {
    it('base preset: clean JS file reports no messages', async() => {
      const code = `/**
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
`;
      const result = await lint([base], code, 'src/app.js');
      assert.deepEqual(result.messages, []);
      assert.deepEqual(result.usedDeprecatedRules, []);
    });

    it('react preset: clean JSX file reports no messages', async() => {
      const code = `export function Greeting() {
  return (
    <div className="greeting">
      <span>Hello</span>
    </div>
  );
}
`;
      const result = await lint([base, react], code, 'src/View.jsx');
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

    it('react preset: clean TSX file reports no messages', {timeout: 60_000}, async() => {
      // Mutation (2026-12-21): rename '@eslint-react/no-leaked-conditional-rendering' to
      // '@eslint-react/xnonexistent' in the TSX block of eslint/react.js.
      // ℹ tests 21
      // ℹ pass 20
      // ℹ fail 1
      // ✖ failing tests:
      // ✖ react preset: clean TSX file reports no messages (14.211ms)
      //   TypeError [Error]: Key "rules": Key "@eslint-react/xnonexistent": Could not find "xnonexistent"
      //   in plugin "@eslint-react".
      const code = `export function Greeting({name}: {name: string}) {
  return (
    <div className="greeting">
      <span>{name}</span>
    </div>
  );
}
`;
      const jsxTypes = `declare namespace JSX {
  interface Element {}
  interface IntrinsicElements { [tag: string]: object }
}
`;
      const sources = {
        'tsconfig.json': JSON.stringify({
          compilerOptions: {
            strict: true,
            module: 'nodenext',
            jsx: 'preserve',
          },
          include: ['src'],
        }),
        'src/jsx.d.ts': jsxTypes,
        'src/ok.tsx': code,
      };
      const presets = [
        base,
        react,
        typescript,
      ];
      const result = await lintTsProject(sources, 'src/ok.tsx', presets);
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
    const longStr = 'a'.repeat(THRESHOLDS.maxLen - 26);
    const result = await lint([base], `export const longLine = '${longStr}';\n`, 'src/app.js');
    assertReports(result, '@stylistic/max-len');
  });

  describe('complexity rule uses THRESHOLDS.complexity', () => {
    it('a function at THRESHOLDS.complexity decision points reports complexity', async() => {
      const result = await lint([base], makeComplexFn(THRESHOLDS.complexity), 'src/app.js');
      assertReports(result, 'complexity');
    });

    it('a function below THRESHOLDS.complexity decision points passes', async() => {
      const result = await lint([base], makeComplexFn(THRESHOLDS.complexity - 1), 'src/app.js');
      assertNotReports(result, 'complexity');
    });
  });

  it('process.env fires in source but not in config files', async() => {
    // The positive (fires in src/app.js) and negative (silent in src/config.js) are in the same it,
    // so a wiring failure in either direction is visible.
    const code = 'export const x = process.env.X;\n';
    const srcResult = await lint([base], code, 'src/app.js');
    const cfgResult = await lint([base], code, 'src/config.js');
    assertReports(srcResult, 'n/no-process-env');
    assertNotReports(cfgResult, 'n/no-process-env');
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
      const code = `/**
 * Render the user card.
 * @param {Object} props - component configuration
 */
export function View({a, b}) {
  return a + b;
}
`;
      const result = await lint([base], code, 'src/app.js');
      assertNotReports(result, 'jsdoc/check-param-names', 'jsdoc/require-param');
    });

    it('a named param with mismatched JSDoc name reports jsdoc/check-param-names', async() => {
      const code = `/**
 * Process an input value.
 * @param {string} other - the item
 * @returns {string} the result
 */
export function f(name) {
  return name;
}
`;
      const result = await lint([base], code, 'src/app.js');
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

  describe('list-style wraps braces and brackets above two items', () => {
    it('a three-property object on one line reports list-style', async() => {
      // Mutation 5 (2026-12-21): remove '{}' override from @stylistic/list-style in eslint/base.js.
      // ℹ tests 16
      // ℹ pass 15
      // ℹ fail 1
      // ✖ failing tests:
      // ✖ a three-property object on one line reports list-style (8.316ms)
      //   AssertionError [ERR_ASSERTION]: expected @stylistic/list-style, got: []
      const result = await lint([base], 'export const point = {x: 1, y: 2, z: 3};\n', 'src/app.js');
      assertReports(result, '@stylistic/list-style');
    });

    it('a three-element array on one line reports list-style', async() => {
      // Mutation 6 (2026-12-21): remove '[]' override from @stylistic/list-style in eslint/base.js.
      // ℹ tests 16
      // ℹ pass 15
      // ℹ fail 1
      // ✖ failing tests:
      // ✖ a three-element array on one line reports list-style (7.9653ms)
      //   AssertionError [ERR_ASSERTION]: expected @stylistic/list-style, got: []
      const result = await lint([base], 'export const xs = [1, 2, 3];\n', 'src/app.js');
      assertReports(result, '@stylistic/list-style');
    });

    it('two-item objects, two-item arrays, and three-argument calls stay on one line', async() => {
      // Mutation 7 (2026-12-21): add maxItems: 2 to top-level singleLine in @stylistic/list-style.
      // ℹ tests 16
      // ℹ pass 15
      // ℹ fail 1
      // ✖ failing tests:
      // ✖ two items, and a three-argument call, stay on one line (7.4269ms)
      //   AssertionError [ERR_ASSERTION]: Expected values to be strictly deep-equal:
      const code = [
        'export const point = {x: 1, y: 2};',
        'export const xs = [1, 2];',
        'export const top = Math.max(1, 2, 3);',
        '',
      ].join('\n');
      const result = await lint([base], code, 'src/app.js');
      assertNotReports(result, '@stylistic/list-style');
    });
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
    await assert.doesNotReject(
      lint(
        [base, react],
        'export function View({flag}) { return (<div>{flag && <b/>}</div>); }\n',
        'src/View.jsx',
      ),
    );
  });

  it('document.createElement in JSX reports no-restricted-syntax', async() => {
    // Mutation 2 (2026-12-21): remove ...domRestrictedSyntax from eslint/react.js.
    // ℹ tests 12
    // ℹ pass 11
    // ℹ fail 1
    // ✖ failing tests:
    // ✖ document.createElement in JSX reports no-restricted-syntax (6.7904ms)
    //   AssertionError [ERR_ASSERTION]: expected no-restricted-syntax, got: []
    const code = `export function mount() {
  const el = document.createElement('div');
  return el;
}
`;
    const result = await lint([base, react], code, 'src/View.jsx');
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
    assertReports(result, 'jsdoc/no-types');
    assertNotReports(result, 'jsdoc/require-param-type');
  });

  it('expect-style expression in a .test.ts file does not report unused-expressions', {
    timeout: 60_000,
  }, async() => {
    // Mutation (2026-12-21): remove the TEST_FILES block from eslint/typescript.js.
    // ℹ tests 21
    // ℹ pass 20
    // ℹ fail 1
    // ✖ failing tests:
    // ✖ expect-style expression in a .test.ts file does not report unused-expressions (23.6542ms)
    //   AssertionError [ERR_ASSERTION]: expected no @typescript-eslint/no-unused-expressions,
    //   got: ["@typescript-eslint/no-unused-expressions","@typescript-eslint/no-unsafe-call",
    //     "@typescript-eslint/no-unsafe-member-access"]
    const result = await lintTsProject({'src/check.test.ts': 'expect(1).to.be.ok;\n'}, 'src/check.test.ts');
    assertNotReports(result, '@typescript-eslint/no-unused-expressions');
  });

  describe('autofix terminates cleanly', () => {
    it('concise arrow with ternary body autofixes cleanly', async() => {
      // Mutation (2026-12-21): add '@stylistic/no-confusing-arrow': IS_ERROR to formatting in
      // eslint/base.js.
      // ℹ tests 21
      // ℹ pass 20
      // ℹ fail 1
      // ✖ failing tests:
      // ✖ concise arrow with ternary body autofixes cleanly (11.9771ms)
      //   AssertionError [ERR_ASSERTION]: Expected values to be strictly deep-equal:
      //   actual: [ { ruleId: '@stylistic/no-confusing-arrow', severity: 2,
      //     message: 'Arrow function used ambiguously with a conditional expression.',
      //     line: 1, column: 18, messageId: 'confusing', endLine: 1, endColumn: 34 } ]
      const result = await lintFixed([base], 'export const f = (a) => a ? 1 : 2;\n', 'src/app.js');
      assert.deepEqual(result.messages, []);
    });

    it('multi-line JSX tag after && autofixes cleanly', async() => {
      // Mutation (2026-12-21): change '@stylistic/jsx-closing-bracket-location' to IS_ERROR (default)
      // in eslint/react.js.
      // ℹ tests 21
      // ℹ pass 20
      // ℹ fail 1
      // ✖ failing tests:
      // ✖ multi-line JSX tag after && autofixes cleanly (42.0373ms)
      //   AssertionError [ERR_ASSERTION]: Expected values to be strictly deep-equal:
      //   actual: [ { ruleId: '@stylistic/indent', severity: 2,
      //     message: 'Expected indentation of 2 spaces but found 14.',
      //     line: 4, column: 1, messageId: 'wrongIndentation', endLine: 4, endColumn: 15 } ]
      const code = 'export function V({a}) {\n  return a && <b\n    id="x"\n      />;\n}\n';
      const result = await lintFixed([base, react], code, 'src/View.jsx');
      assert.deepEqual(result.messages, []);
    });

    it('multi-line JSX element after && autofixes cleanly', async() => {
      // Mutation (2026-12-21): change '@stylistic/jsx-closing-tag-location' to IS_ERROR (default)
      // in eslint/react.js.
      // ✖ multi-line JSX element after && autofixes cleanly (10.8952ms)
      //   AssertionError [ERR_ASSERTION]: Expected values to be strictly deep-equal:
      //   actual: [ { ruleId: '@stylistic/jsx-closing-tag-location', severity: 2,
      //     message: 'Expected closing tag to match indentation of opening.', line: 6, column: 7 } ]
      const code = [
        'export function V({a}) {',
        '  return (',
        '    <div>',
        '      {a && <p>',
        '        text',
        '      </p>}',
        '    </div>',
        '  );',
        '}',
        '',
      ].join('\n');
      const result = await lintFixed([base, react], code, 'src/View.jsx');
      assert.deepEqual(result.messages, []);
    });

    it('comma-joined variable declaration autofixes to separate declarations', async() => {
      // Mutation (2026-12-21): add '@stylistic/one-var-declaration-per-line': IS_ERROR to formatting
      // in eslint/base.js.
      // ℹ tests 21
      // ℹ pass 20
      // ℹ fail 1
      // ✖ failing tests:
      // ✖ comma-joined variable declaration autofixes to separate declarations (12.2574ms)
      //   AssertionError [ERR_ASSERTION]: Expected values to be strictly equal:
      //   actual: 'export function f() {\n  let a = 1;\n  let\n    b = 2;\n  a++;\n  b++;\n  return a + b;\n}\n'
      //   expected: 'export function f() {\n  let a = 1;\n  let b = 2;\n  a++;\n  b++;\n  return a + b;\n}\n'
      const code = 'export function f() {\n  let a = 1, b = 2;\n  a++;\n  b++;\n  return a + b;\n}\n';
      const result = await lintFixed([base], code, 'src/app.js');
      assert.equal(
        result.output,
        'export function f() {\n  let a = 1;\n  let b = 2;\n  a++;\n  b++;\n  return a + b;\n}\n',
      );
    });
  });
});
