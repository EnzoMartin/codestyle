import assert from 'node:assert/strict';
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import {tmpdir} from 'node:os';
import {dirname, join} from 'node:path';
import {describe, it} from 'node:test';
import {ESLint} from 'eslint';
import {getJscpdReport} from 'jscpd';
import ts from 'typescript';
import base from '../eslint/base.js';
import jsx from '../eslint/jsx.js';
import react from '../eslint/react.js';
import scripts from '../eslint/scripts.js';
import {THRESHOLDS} from '../eslint/shared.js';
import typescript from '../eslint/typescript.js';
import pkg from '../package.json' with {type: 'json'};

// JSX factory that collapses an element tree to a plain joined-text string.
// Used to compare rendered output before and after autofix without running a browser.
const H_FACTORY = 'function h(t, p, ...c) { return c.flat(Infinity).join(""); }\n';

/**
 * Compile JSX source to a runnable ES module using a plain-string jsxFactory.
 * @param {string} jsxCode - source with JSX expressions
 * @returns {string} module source with the h factory prepended
 */
function compileJsx(jsxCode) {
  const {outputText} = ts.transpileModule(jsxCode, {
    compilerOptions: {
      jsx: ts.JsxEmit.React,
      jsxFactory: 'h',
      module: ts.ModuleKind.ESNext,
    },
  });
  return H_FACTORY + outputText;
}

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
 * Lint+fix JSX code and assert that lintFixed does not change the rendered text.
 * The exported component must be named `comp`.
 * @param {string} code - JSX source with `export const comp = ...`
 * @param {Object} props - passed to comp() after compilation
 */
async function assertFixPreservesRendering(code, props) {
  const fixed = await lintFixed([base, react], code, 'src/View.jsx');
  const fixedCode = fixed.output ?? code;
  const url = (src) => {
    return `data:text/javascript,${encodeURIComponent(compileJsx(src))}`;
  };
  const before = (await import(url(code))).comp(props);
  const after = (await import(url(fixedCode))).comp(props);
  assert.equal(after, before);
}

/**
 * Build a function with `ifs` separate if statements (cognitive complexity = ifs).
 * @param {number} ifs
 */
function makeComplexFn(ifs) {
  const branches = Array.from({length: ifs}, (_, i) => {
    return [
      `  if (n === ${i}) {`,
      `    return ${i};`,
      '  }',
    ].join('\n');
  }).join('\n');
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
  const ruleIds = result.messages.map((m) => {
    return m.ruleId;
  });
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
  const reported = result.messages.map((m) => {
    return m.ruleId;
  });
  for (const ruleId of ruleIds) {
    assert.ok(
      !reported.includes(ruleId),
      `expected no ${ruleId}, got: ${JSON.stringify(reported)}`,
    );
  }
}

describe('npm scripts', () => {
  for (const name of ['lint', 'lint:check']) {
    it(`${name} detects JavaScript copied into TypeScript`, (t) => {
      const dir = mkdtempSync(join(tmpdir(), 'codestyle-jscpd-'));
      t.after(() => {
        rmSync(dir, {recursive: true, force: true});
      });
      const code = makeComplexFn(4);
      writeProject(dir, {
        '.jscpd.json': readFileSync(new URL('../.jscpd.json', import.meta.url)),
        'original.js': code,
        'copy.ts': code.replace('f(n)', 'f(n: number)'),
      });
      const command = pkg.scripts[name].split(' && ').find((step) => {
        return step.startsWith('jscpd ');
      });
      const {duplicates} = getJscpdReport(command.split(' ').slice(1), {cwd: dir});
      assert.equal(duplicates.length, 1);
    });
  }
});

describe('preset decisions', () => {
  it('skips docs folders at any depth, and nothing else that starts with docs', async() => {
    // Mutation: remove '**/docs/**' from the ignores in eslint/base.js.
    // ✖ skips docs folders at any depth: expected true, true, false, false; got four times false
    const eslint = new ESLint({overrideConfigFile: true, overrideConfig: base});
    const paths = ['docs/build.mjs', 'packages/app/docs/deck.js', 'scripts/docs-audit/run.mjs', 'src/docs.js'];
    const ignored = await Promise.all(paths.map((path) => {
      return eslint.isPathIgnored(path);
    }));
    assert.deepEqual(ignored, [true, true, false, false]);
  });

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

  describe('cognitive complexity catches outliers only', () => {
    const rule = 'sonarjs/cognitive-complexity';

    it('a function above the limit reports', async() => {
      const code = makeComplexFn(THRESHOLDS.cognitiveComplexity + 1);
      assertReports(await lint([base], code, 'src/app.js'), rule);
    });

    it('a function at the limit passes, whatever its cyclomatic complexity', async() => {
      const code = makeComplexFn(THRESHOLDS.cognitiveComplexity);
      assertNotReports(await lint([base], code, 'src/app.js'), rule, 'complexity');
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

  describe('list-style wraps braces and brackets above five items', () => {
    const rule = '@stylistic/list-style';

    it('a six-property object on one line reports list-style', async() => {
      const code = 'export const point = {a: 1, b: 2, c: 3, d: 4, e: 5, f: 6};\n';
      assertReports(await lint([base], code, 'src/app.js'), rule);
    });

    it('a six-element array on one line reports list-style', async() => {
      assertReports(await lint([base], 'export const xs = [1, 2, 3, 4, 5, 6];\n', 'src/app.js'), rule);
    });

    it('five-item objects, five-item arrays, and six-argument calls stay on one line', async() => {
      const code = [
        'export const point = {a: 1, b: 2, c: 3, d: 4, e: 5};',
        'export const xs = [1, 2, 3, 4, 5];',
        'export const top = Math.max(1, 2, 3, 4, 5, 6);',
        '',
      ].join('\n');
      assertNotReports(await lint([base], code, 'src/app.js'), rule);
    });
  });

  it('a comment may be longer than code, up to its own limit', async() => {
    const comment = (length) => {
      return `// ${'a '.repeat(length)}`.slice(0, length - 1).concat('.\n');
    };
    assertNotReports(await lint([base], comment(THRESHOLDS.maxCommentLen), 'src/app.js'), '@stylistic/max-len');
    assertReports(await lint([base], comment(THRESHOLDS.maxCommentLen + 1), 'src/app.js'), '@stylistic/max-len');
  });

  it('keeps grouping parentheses and an else after a return', async() => {
    const code = [
      'export const pick = (a, b) => {',
      '  if (a) {',
      '    return {...(a.x ?? b)};',
      '  } else if (b) {',
      '    return !(b.y);',
      '  } else {',
      '    return null;',
      '  }',
      '};',
      '',
    ].join('\n');
    assertNotReports(await lint([base], code, 'src/app.js'), '@stylistic/no-extra-parens', 'no-else-return');
  });

  it('allows a null check with ==, a call above the function and a capitalised call', async() => {
    const code = [
      'export const read = (x) => (x == null ? undefined : make(Wrap(x)));',
      '',
      'function make(value) {',
      '  return value;',
      '}',
      '',
      'function Wrap(value) {',
      '  return value;',
      '}',
      '',
    ].join('\n');
    const result = await lint([base], code, 'src/app.js');
    assertNotReports(result, 'eqeqeq', 'no-use-before-define', 'new-cap', 'no-undefined');
    assertReports(await lint([base], 'export const same = (x) => x == 1;\n', 'src/app.js'), 'eqeqeq');
  });

  it('scripts frees only the named files to print, exit and block', async() => {
    const code = [
      'import {readFileSync} from \'node:fs\';',
      '',
      'console.log(readFileSync(process.env.INPUT));',
      'process.exit(1);',
      '',
    ].join('\n');
    const rules = ['no-console', 'n/no-sync', 'n/no-process-env', 'n/no-process-exit'];
    const presets = [base, scripts(['tools/**'])];
    assertNotReports(await lint(presets, code, 'tools/app.js'), ...rules);
    const elsewhere = await lint(presets, code, 'src/app.js');
    rules.forEach((rule) => {
      return assertReports(elsewhere, rule);
    });
  });

  it('knows the injected JSX factory in the jsx preset only', async() => {
    const code = 'export const view = () => h(Fragment);\n';
    assertNotReports(await lint([base, jsx], code, 'src/app.jsx'), 'no-undef');
    assertReports(await lint([base, react], code, 'src/app.jsx'), 'no-undef');
  });

  it('treats a nested test folder as tests', async() => {
    const code = 'console.log(1);\n';
    assertNotReports(await lint([base], code, 'server/test/helper.js'), 'no-console');
    assertReports(await lint([base], code, 'server/app.js'), 'no-console');
  });

  describe('async function without await', () => {
    const code = 'export const load = async() => 1;\n';

    it('passes in JavaScript, where the rule cannot see that a call returns a promise', async() => {
      assertNotReports(await lint([base], code, 'src/app.js'), 'require-await');
    });

    it('reports in TypeScript source and passes in a TypeScript test', {timeout: 60_000}, async() => {
      const sources = {'src/app.ts': code, 'src/app.test.ts': code};
      const rule = '@typescript-eslint/require-await';
      assertReports(await lintTsProject(sources, 'src/app.ts'), rule);
      assertNotReports(await lintTsProject(sources, 'src/app.test.ts'), rule, 'require-await');
    });
  });

  it('autofix keeps a named function callback, which can be a constructor', async() => {
    const code = 'export const make = (wrap) => wrap(function Fake() {\n  return 1;\n});\n';
    assertNotReports(await lint([base], code, 'src/app.js'), 'prefer-arrow-callback');
  });

  it('a destructuring stays let when one of its names is reassigned', async() => {
    const code = 'export function f(o) {\n  let {a, b} = o;\n  a += b;\n  return a;\n}\n';
    assertNotReports(await lint([base], code, 'src/app.js'), 'prefer-const');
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

    it('arrow functions without braces gain braces and a return', async() => {
      // Mutation (2026-12-25): change 'arrow-body-style' to [IS_ERROR, 'as-needed'] in eslint/base.js.
      // ℹ tests 44
      // ℹ pass 43
      // ℹ fail 1
      // ✖ arrow functions without braces gain braces and a return (6.5898ms)
      //   AssertionError [ERR_ASSERTION]: Expected values to be strictly equal:
      //   actual: undefined,
      //   expected: 'export const names = (items) => {\n  return items.map((item) => {\n    return item.name;\n  });\n};\n'
      const code = 'export const names = (items) => items.map((item) => item.name);\n';
      const result = await lintFixed([base], code, 'src/app.js');
      assert.deepEqual(result.messages, []);
      assert.equal(result.output, [
        'export const names = (items) => {',
        '  return items.map((item) => {',
        '    return item.name;',
        '  });',
        '};',
        '',
      ].join('\n'));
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

  describe('autofix preserves rendered text', () => {
    // Verifies that the two absent layout rules are absent: lintFixed must not change rendered output.

    // Mutation A (expression/text cases): add '@stylistic/jsx-one-expression-per-line':
    // ['error', {allow: 'single-child'}] to jsxLayout in eslint/jsx.js.
    // ℹ tests 32
    // ℹ pass 28
    // ℹ fail 4
    // ✖ failing tests:
    // ✖ adjacent text and expressions on one line (31.9987ms)
    //   AssertionError [ERR_ASSERTION]: Expected values to be strictly equal:
    //   + actual - expected
    //   + 'Name · Deposit5 · Sale7'
    //   - 'Name · Deposit 5 · Sale 7'
    // ✖ nested element between two text nodes (23.7583ms)
    //   AssertionError [ERR_ASSERTION]: Expected values to be strictly equal:
    //   + actual - expected
    //   + 'Width =42 units'
    //   - 'Width = 42 units'
    // ✖ text, expression, text in multiline JSX (23.2704ms)
    //   AssertionError [ERR_ASSERTION]: Expected values to be strictly equal:
    //   + actual - expected
    //   + 'start X middleY'
    //   - 'start X middle Y'
    // ✖ trailing expression and space before closing tag of multiline-opening element (16.0158ms)
    //   AssertionError [ERR_ASSERTION]: Expected values to be strictly equal:
    //   + actual - expected
    //   + ' total 5'
    //   - ' total 5 '

    it('adjacent text and expressions on one line', async() => {
      await assertFixPreservesRendering(
        'export const comp = ({row}) => <p>{row.name} · Deposit {row.a} · Sale {row.b}</p>;\n',
        {row: {
          name: 'Name',
          a: '5',
          b: '7',
        }},
      );
    });

    it('nested element between two text nodes', async() => {
      await assertFixPreservesRendering(
        'export const comp = ({label, v}) => <p>{label} = <em>{v}</em> units</p>;\n',
        {label: 'Width', v: 42},
      );
    });

    it('text, expression, text in multiline JSX', async() => {
      await assertFixPreservesRendering(
        'export const comp = ({a, b}) => (\n  <span>\n    start {a} middle {b}\n  </span>\n);\n',
        {a: 'X', b: 'Y'},
      );
    });

    it('text between multiline-opening and closing tag', async() => {
      // Mutation B: add '@stylistic/jsx-closing-tag-location': ['error', 'line-aligned']
      // to jsxLayout in eslint/jsx.js.
      // ℹ tests 32
      // ℹ pass 30
      // ℹ fail 2
      // ✖ failing tests:
      // ✖ text between multiline-opening and closing tag (19.5413ms)
      //   AssertionError [ERR_ASSERTION]: Expected values to be strictly equal:
      //
      //   ' ·' !== ' · '
      // ✖ trailing expression and space before closing tag of multiline-opening element (13.1886ms)
      //   AssertionError [ERR_ASSERTION]: Expected values to be strictly equal:
      //   + actual - expected
      //   + ' total 5'
      //   - ' total 5 '
      await assertFixPreservesRendering(
        'export const comp = () => <strong\n  id="x"\n  title="y"> · </strong>;\n',
        {},
      );
    });

    it('trailing expression and space before closing tag of multiline-opening element', async() => {
      // Covered by both Mutation A (above) and Mutation B (see 'text between' test).
      // The two rules fail it independently.
      await assertFixPreservesRendering(
        'export const comp = ({n}) => <span\n  id="x"> total {n} </span>;\n',
        {n: 5},
      );
    });
  });

  describe('react preset hook rules apply to .js and .ts files', () => {
    // Positive controls: the two hook tests prove @eslint-react rules are wired for .js and .ts.
    // The negative case (server module) relies on these as its positive control (R2d).

    it('hook in a .js file reports rules-of-hooks and exhaustive-deps', async() => {
      // Mutation: change files: SOURCE_FILES to files: JSX_FILES for react.configs.recommended
      // and the severity-override block in eslint/react.js.
      // ℹ tests 28
      // ℹ pass 26
      // ℹ fail 2
      // ✖ failing tests:
      // ✖ hook in a .js file reports rules-of-hooks and exhaustive-deps (9.0698ms)
      //   AssertionError [ERR_ASSERTION]: expected @eslint-react/rules-of-hooks, got: []
      const code = [
        "import {useEffect, useEffectEvent} from 'react';",
        'export function useExample(value, onChange) {',
        '  const notify = useEffectEvent(onChange);',
        '  const handlers = {notify, value};',
        '  useEffect(() => {',
        '    handlers.notify(handlers.value);',
        '  }, []);',
        '}',
        '',
      ].join('\n');
      const result = await lint([base, react], code, 'src/use-example.js');
      assertReports(result, '@eslint-react/rules-of-hooks');
      assertReports(result, '@eslint-react/exhaustive-deps');
    });

    it('hook in a .ts file reports rules-of-hooks and exhaustive-deps', {timeout: 60_000}, async() => {
      // Mutation: same as the .js case above — change SOURCE_FILES to JSX_FILES.
      // ℹ tests 28
      // ℹ pass 26
      // ℹ fail 2
      // ✖ failing tests:
      // ✖ hook in a .ts file reports rules-of-hooks and exhaustive-deps (35.4466ms)
      //   AssertionError [ERR_ASSERTION]: expected @eslint-react/rules-of-hooks,
      //   got: ["@typescript-eslint/no-unsafe-assignment","@typescript-eslint/no-unsafe-call",...]
      const code = [
        "import {useEffect, useEffectEvent} from 'react';",
        'export function useExample(value: unknown, onChange: () => void) {',
        '  const notify = useEffectEvent(onChange);',
        '  const handlers = {notify, value};',
        '  useEffect(() => {',
        '    handlers.notify(handlers.value);',
        '  }, []);',
        '}',
        '',
      ].join('\n');
      // TypeScript type annotations require the TS parser; lintTsProject sets up projectService.
      const result = await lintTsProject(
        {'src/use-example.ts': code},
        'src/use-example.ts',
        [
          base,
          react,
          typescript,
        ],
      );
      assertReports(result, '@eslint-react/rules-of-hooks');
      assertReports(result, '@eslint-react/exhaustive-deps');
    });

    it('plain server .js module with no React has no @eslint-react findings', async() => {
      // Path marker: n/no-process-env fires, proving base+react preset was applied to this file.
      // Positive control: the two hook tests above confirm @eslint-react rules fire on .js files.
      const code = [
        "import {readFileSync} from 'node:fs';",
        'export function loadConfig(path) {',
        '  const raw = process.env.CONFIG ?? readFileSync(path, \'utf8\');',
        '  return JSON.parse(raw);',
        '}',
        '',
      ].join('\n');
      const result = await lint([base, react], code, 'src/server.js');
      assertReports(result, 'n/no-process-env'); // path marker: preset ran
      assertNotReports(
        result,
        '@eslint-react/rules-of-hooks',
        '@eslint-react/exhaustive-deps',
        '@eslint-react/no-array-index-key',
      );
    });
  });

  describe('[base, jsx] preset', () => {
    it('clean JSX file reports no messages', async() => {
      const code = [
        'export function Greeting() {',
        '  return (',
        '    <div className="greeting">',
        '      <span>Hello</span>',
        '    </div>',
        '  );',
        '}',
        '',
      ].join('\n');
      const result = await lint([base, jsx], code, 'src/View.jsx');
      assert.deepEqual(result.messages, []);
      assert.deepEqual(result.usedDeprecatedRules, []);
    });

    it('single-quoted JSX attribute reports jsx-quotes', async() => {
      // Mutation: remove '@stylistic/jsx-quotes' from jsxLayout in eslint/jsx.js.
      // ℹ tests 32
      // ℹ pass 30
      // ℹ fail 2 (also breaks the top-level 'single-quoted JSX attribute reports jsx-quotes' test)
      // ✖ failing tests:
      // ✖ single-quoted JSX attribute reports jsx-quotes (16.2164ms)
      //   AssertionError [ERR_ASSERTION]: expected @stylistic/jsx-quotes,
      //   got: ["@stylistic/brace-style","@stylistic/max-statements-per-line","@stylistic/brace-style"]
      // ✖ single-quoted JSX attribute reports jsx-quotes (5.0564ms)
      //   AssertionError [ERR_ASSERTION]: expected @stylistic/jsx-quotes,
      //   got: ["@stylistic/brace-style","@stylistic/max-statements-per-line","@stylistic/brace-style"]
      const result = await lint(
        [base, jsx],
        "export function Bad() { return <div className='x' />; }\n",
        'src/View.jsx',
      );
      assertReports(result, '@stylistic/jsx-quotes');
    });

    it('document.createElement in JSX is allowed without react preset', async() => {
      // Mutation: add 'no-restricted-syntax' with the DOM restriction to eslint/jsx.js.
      // ℹ tests 32
      // ℹ pass 31
      // ℹ fail 1
      // ✖ failing tests:
      // ✖ document.createElement in JSX is allowed without react preset (4.5808ms)
      //   AssertionError [ERR_ASSERTION]: expected no no-restricted-syntax, got: ["no-restricted-syntax"]
      const code = [
        'export function mount() {',
        "  const el = document.createElement('div');",
        '  return el;',
        '}',
        '',
      ].join('\n');
      const result = await lint([base, jsx], code, 'src/View.jsx');
      assertNotReports(result, 'no-restricted-syntax');
    });
  });
});
