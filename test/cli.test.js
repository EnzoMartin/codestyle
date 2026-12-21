/**
 * End-to-end tests for the npm codestyle runner.
 *
 * Spawns bin/codestyle.js against consumer projects written to test/.tmp/.
 * Projects sit below this repository's root so their ESLint resolves from our
 * node_modules, mirroring how a consumer install is found.
 *
 * Runner contract: see the "Command reference" section in README.md.
 */
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {dirname, join, resolve} from 'node:path';
import {fileURLToPath, pathToFileURL} from 'node:url';
import {afterEach, describe, it} from 'node:test';
import {writeProject} from './project.js';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const BIN = join(ROOT, 'bin/codestyle.js');
const TMP = join(ROOT, 'test/.tmp');
const BASE_CONFIG_URL = pathToFileURL(join(ROOT, 'eslint/base.js')).href;
const DEFAULTS = {
  'package.json': JSON.stringify({
    name: 'fixture',
    private: true,
    type: 'module',
    main: 'src/index.js',
    scripts: {test: 'node --test'},
  }),
  'eslint.config.js': `import base from '${BASE_CONFIG_URL}';\nexport default [...base];\n`,
  // knip treats eslint.config.js as an unused file when the fixture has no eslint devDependency to
  // activate knip's ESLint plugin. Ignoring it keeps fixture findings limited to what each case plants.
  'knip.json': JSON.stringify({ignore: ['eslint.config.js']}),
};

/** Directories created by project() in the current test; cleared by afterEach. */
let _createdDirs = [];

/**
 * Create a consumer project below this repository, so its ESLint resolves from our node_modules.
 * @param {Object} sources - relative path to content
 * @returns {string} the project directory
 */
function project(sources) {
  mkdirSync(TMP, {recursive: true});
  const dir = writeProject(mkdtempSync(join(TMP, 'cli-')), {...DEFAULTS, ...sources});
  _createdDirs.push(dir);
  return dir;
}

/**
 * Spawn bin/codestyle.js in dir with the given args and return the spawnSync result.
 * @param {string} dir
 * @param {Array<string>} args
 * @returns {Object} spawnSync result
 */
function codestyle(dir, args) {
  return spawnSync(process.execPath, [BIN, ...args], {cwd: dir, encoding: 'utf8', timeout: 120_000});
}

/**
 * Read out/codestyle-report.json and return both the index object and a by-name entry map.
 * @param {string} dir - project root
 * @returns {{index: Object, entries: Object}} index is the full parsed JSON; entries maps tool name to entry
 */
function readIndex(dir) {
  const index = JSON.parse(readFileSync(join(dir, 'out', 'codestyle-report.json'), 'utf8'));
  const entries = Object.fromEntries(index.tools.map((e) => [e.tool, e]));
  return {index, entries};
}

// A 30-line function body, free of ESLint findings. The same body placed in two JS files
// under different names triggers a jscpd clone; in two .py files it stays invisible to the
// npm runner because '--format javascript,jsx,typescript,tsx' limits scanning to JS formats.
const CLONE_BODY_ALPHA = `export function processDataAlpha(items) {
  const result = [];
  let runningTotal = 0;
  let runningCount = 0;
  let runningMin = null;
  let runningMax = null;
  for (const item of items) {
    result.push(item);
    runningTotal += item;
    runningCount += 1;
    if (runningMin === null || item < runningMin) {
      runningMin = item;
    }
    if (runningMax === null || item > runningMax) {
      runningMax = item;
    }
  }
  if (runningCount === 0) {
    return {sum: 0, avg: 0, count: 0};
  }
  const average = runningTotal / runningCount;
  const spread = runningMax - runningMin;
  const lower = result.filter((v) => v < average);
  const upper = result.filter((v) => v >= average);
  const p50 = (runningMin + runningMax) / 2;
  return {
    sum: runningTotal,
    avg: average,
    count: runningCount,
    min: runningMin,
    max: runningMax,
    spread,
    lower,
    upper,
    p50,
    items: result,
  };
}
`;

const CLONE_BODY_BETA = CLONE_BODY_ALPHA.replace('processDataAlpha', 'processDataBeta');

// Unfixable finding fixture: five parameters exceed the max-params threshold of 3.
// max-params is not auto-fixable. Params are prefixed with _ so no-unused-vars does not also fire.
const UNFIXABLE_SRC = `export function f(_a, _b, _c, _d, _e) {
  return _a + _b + _c + _d + _e;
}
`;

describe('runner contract', () => {
  afterEach(() => {
    for (const d of _createdDirs) {
      rmSync(d, {recursive: true, force: true});
    }
    _createdDirs = [];
  });

  it('autofix rewrites a double-quoted string to single-quoted and exits 0', {timeout: 180_000}, () => {
    // lib/cli.js main() → planRuns → eslintRun: --fix is in args when check=false.
    // lib/cli.js aggregate: 0 when no tool reports findings.
    // Positive control for '--check does not rewrite source and exits 1 when a fixable finding exists'.
    const dir = project({'src/index.js': 'export const name = "x";\n'});
    const result = codestyle(dir, []);
    assert.equal(result.status, 0);
    assert.equal(readFileSync(join(dir, 'src/index.js'), 'utf8'), "export const name = 'x';\n");
  });

  it('--check does not rewrite source and exits 1 when a fixable finding exists', {timeout: 180_000}, () => {
    // lib/tools.js eslintRun: --fix is absent when check=true (line: ...(check ? [] : ['--fix'])).
    // lib/cli.js aggregate: 1 when any tool reports findings.
    //
    // Mutation 1 (eslintRun always passes --fix) refutes this case:
    //   ✖ --check does not rewrite source and exits 1 when a fixable finding exists (3653ms)
    //   ℹ tests 10
    //   ℹ pass 9
    //   ℹ fail 1
    const dir = project({'src/index.js': 'export const name = "x";\n'});
    const result = codestyle(dir, ['--check']);
    assert.equal(result.status, 1);
    assert.equal(readFileSync(join(dir, 'src/index.js'), 'utf8'), 'export const name = "x";\n');
  });

  it('autofix still exits 1 when an unfixable finding remains', {timeout: 180_000}, () => {
    // lib/cli.js aggregate: 1 because ESLint exits 1 (max-params is unfixable).
    // Positive control for '--report indexes every tool' eslint.findings === 1.
    //
    // Mutation 2 (aggregate always returns 0) refutes this case:
    //   ✖ --check does not rewrite source and exits 1 when a fixable finding exists (3682ms)
    //   ✖ autofix still exits 1 when an unfixable finding remains (3689ms)
    //   ✖ --report indexes every tool in run order with mode, exitCode, and exact ESLint count (3683ms)
    //   ✖ extra arguments after -- reach ESLint and can suppress a warning (3724ms)
    //   ℹ tests 10
    //   ℹ pass 6
    //   ℹ fail 4
    const dir = project({'src/index.js': UNFIXABLE_SRC});
    const result = codestyle(dir, []);
    assert.equal(result.status, 1);
  });

  it(
    '--report indexes every tool in run order with mode, exitCode, and exact ESLint count',
    {timeout: 180_000},
    () => {
    // lib/cli.js writeIndex: writes mode, exitCode, and tools[] in planRuns order.
    // lib/tools.js eslintRun count: sum of errorCount + warningCount across the results array.
    // jscpd.status === 'clean' is the positive control for 'a duplicated JS block is exactly one jscpd clone'.
      const dir = project({'src/index.js': UNFIXABLE_SRC});
      codestyle(dir, ['--check', '--report', 'out']);
      const {index, entries} = readIndex(dir);
      assert.equal(index.mode, 'check');
      assert.equal(index.exitCode, 1);
      assert.deepEqual(Object.keys(entries), ['knip', 'eslint', 'jscpd', 'knip-production']);
      assert.equal(entries.eslint.findings, 1);
      assert.ok(existsSync(join(dir, 'out', 'eslint.json')));
      assert.equal(entries.jscpd.status, 'clean');
      assert.equal(entries.jscpd.findings, 0);
      for (const entry of index.tools) {
        assert.deepEqual(Object.keys(entry), ['tool', 'status', 'exitCode', 'findings', 'report']);
      }
    },
  );

  it(
    'knip counts every issue kind, and knip-production adds an export only tests use',
    {timeout: 180_000},
    () => {
    // lib/tools.js countKnip: sums every array-valued key except 'owners' across issues rows.
    // knip.findings === 2: unused export (unused fn) + unlisted dependency (does-not-exist).
    // knip-production.findings === 3: adds onlyInTest, which test-only use does not protect.
    //
    // Mutation 4 initial run (countKnip counts only 'exports'): the original fixture had only
    // export findings (knip.findings===1, knip-production.findings===2). Counting only exports
    // returned the same values as countKnip, so the assertions still passed. That was a
    // refutation. The fixture was then strengthened with an unlisted dependency
    // (noop from 'does-not-exist') so the mutation fails: countKnip returns 2 and 3
    // (export+unlisted), but counting only exports returns 1 and 2 (the export only).
    //
    // Mutation 4 (countKnip counts only 'exports') after strengthening:
    //   ✖ knip counts every issue kind, and knip-production adds an export only tests use (3796.5008ms)
    //   ℹ tests 11
    //   ℹ pass 10
    //   ℹ fail 1
      const dir = project({
        'src/index.js': [
          "import {used} from './util.js';",
          "import noop from 'does-not-exist';",
          'export const result = used() + String(noop);',
          '',
        ].join('\n'),
        'src/util.js': [
          'export function used() { return 1; }',
          'export function onlyInTest() { return 2; }',
          'export function unused() { return 3; }',
          '',
        ].join('\n'),
        'test/util.test.js': [
          "import {onlyInTest} from '../src/util.js';",
          'onlyInTest();',
          '',
        ].join('\n'),
      // knip.json is inherited from DEFAULTS (ignore: ['eslint.config.js']); auto-discovery
      // picks up test/util.test.js via the 'node --test' script. Under --production, the test
      // file is excluded as an entry, making onlyInTest unused.
      });
      codestyle(dir, ['--check', '--report', 'out']);
      const {entries} = readIndex(dir);
      assert.equal(entries.knip.findings, 2);
      assert.equal(entries['knip-production'].findings, 3);
    },
  );

  it('a duplicated JS block is exactly one jscpd clone', {timeout: 180_000}, () => {
    // lib/tools.js jscpdRun count: statistics.total.clones from jscpd-report.json.
    // Positive control for 'the npm runner scans JS formats only and ignores Python files'.
    //
    // Mutation 3 (drop --format from jscpdRun) refutes 'the npm runner scans JS formats only...'
    // (see its mutation record). This case itself is unaffected because jscpd finds the clone
    // with or without --format.
    const dir = project({
      'src/index.js': "export const version = '1.0.0';\n",
      'src/alpha.js': CLONE_BODY_ALPHA,
      'src/beta.js': CLONE_BODY_BETA,
    });
    codestyle(dir, ['--check', '--report', 'out']);
    const {entries} = readIndex(dir);
    assert.equal(entries.jscpd.status, 'findings');
    assert.equal(entries.jscpd.findings, 1);
  });

  it('the npm runner scans JS formats only and ignores Python files', {timeout: 180_000}, () => {
    // lib/tools.js jscpdRun: '--format javascript,jsx,typescript,tsx' limits scanning.
    // 'a duplicated JS block is exactly one jscpd clone' is the positive control.
    //
    // Mutation 3 (drop --format from jscpdRun) refutes this case:
    //   ✖ the npm runner scans JS formats only and ignores Python files (3672ms)
    //   ℹ tests 10
    //   ℹ pass 9
    //   ℹ fail 1
    const pyBody = `def process_data_alpha(items):
    result = []
    running_total = 0
    running_count = 0
    running_min = None
    running_max = None
    for item in items:
        result.append(item)
        running_total += item
        running_count += 1
        if running_min is None or item < running_min:
            running_min = item
        if running_max is None or item > running_max:
            running_max = item
    if running_count == 0:
        return {"sum": 0, "avg": 0, "count": 0}
    average = running_total / running_count
    spread = running_max - running_min
    lower = [v for v in result if v < average]
    upper = [v for v in result if v >= average]
    p50 = (running_min + running_max) / 2
    return {"sum": running_total, "avg": average, "count": running_count,
            "min": running_min, "max": running_max, "spread": spread,
            "lower": lower, "upper": upper, "p50": p50, "items": result}
`;
    const dir = project({
      'src/index.js': "export const version = '1.0.0';\n",
      'src/alpha.py': pyBody,
      'src/beta.py': pyBody.replace('process_data_alpha', 'process_data_beta'),
    });
    codestyle(dir, ['--check', '--report', 'out']);
    const {entries} = readIndex(dir);
    assert.equal(entries.jscpd.findings, 0);
  });

  it('extra arguments after -- reach ESLint and can suppress a warning', {timeout: 180_000}, () => {
    // lib/cli.js parseOptions: argv is split at the first '--'; extra goes to eslintRun args.
    // lib/tools.js eslintRun: ...extra appears in the args array before '.'.
    //
    // Mutation 5 (drop ...extra from eslintRun args) refutes this case:
    //   ✖ extra arguments after -- reach ESLint and can suppress a warning (7454ms)
    //   ℹ tests 10
    //   ℹ pass 9
    //   ℹ fail 1
    const dir = project({'src/index.js': 'export const x = 1;\nconsole.log(x);\n'});
    const withoutRule = codestyle(dir, ['--check']);
    assert.equal(withoutRule.status, 1);
    const withRule = codestyle(dir, ['--check', '--', '--rule', 'no-console: off']);
    assert.equal(withRule.status, 0);
  });

  it('an invalid ESLint config exits 2 and every tool is in the index', {timeout: 180_000}, () => {
    // lib/cli.js aggregate: returns 2 when any entry has status 'error'.
    // lib/cli.js classify: exit code 2 from ESLint maps to 'error'.
    // lib/cli.js execute: blocked entries and errored tools return status 'error' in the index.
    // Every planned tool runs even when an earlier one errors.
    const dir = project({'eslint.config.js': 'export default [;\n'});
    const result = codestyle(dir, ['--check', '--report', 'out']);
    assert.equal(result.status, 2);
    const {index, entries} = readIndex(dir);
    assert.deepEqual(Object.keys(entries), ['knip', 'eslint', 'jscpd', 'knip-production']);
    assert.equal(index.tools.length, 4);
    assert.equal(entries.eslint.status, 'error');
  });

  it('a malformed .jscpd.json is recorded as a jscpd error and every tool still runs', {timeout: 180_000}, () => {
    // lib/cli.js execute: when jscpd exits 1 (findings) but writes no report, the report read
    // fails and execute returns an error entry with a message. The index is still written and
    // all four tools appear because every tool runs even when an earlier one errors.
    const dir = project({'.jscpd.json': '{bad'});
    const result = codestyle(dir, ['--check', '--report', 'out']);
    assert.equal(result.status, 2);
    const {index, entries} = readIndex(dir);
    assert.equal(index.tools.length, 4);
    assert.equal(entries.jscpd.status, 'error');
    assert.ok(entries.jscpd.message, 'expected a message on the jscpd error entry');
  });

  it('an unknown option exits 2 and prints the usage line', {timeout: 180_000}, () => {
    // lib/cli.js parseOptions: parseArgs throws for unrecognised options;
    // main() returns 2 and writes the USAGE string to stderr.
    const dir = project({});
    const result = codestyle(dir, ['--nope']);
    assert.equal(result.status, 2);
    assert.ok(result.stderr.includes('Usage: codestyle'));
  });

  it('a blocked tool is recorded as an error and all other tools still run', {timeout: 180_000}, () => {
    // lib/tools.js eslintRun: when eslint cannot be resolved from cwd, returns a blocked run.
    // lib/cli.js execute: blocked entries return
    //   {tool, status:'error', exitCode:null, findings:null, report:null, message}.
    // lib/cli.js aggregate: returns 2 when any entry has status 'error'.
    // Every planned tool runs even when an earlier one is blocked.
    //
    // The project is created in os.tmpdir() (outside the repo tree) so eslint cannot be
    // resolved from its cwd. knip and jscpd use ownRequire (codestyle's own node_modules)
    // and are unaffected.
    //
    // Mutation 6 (blocked entry omits message field):
    //   ✖ a blocked tool is recorded as an error and all other tools still run (861.0352ms)
    //   ℹ tests 12
    //   ℹ pass 11
    //   ℹ fail 1
    const extDir = mkdtempSync(join(tmpdir(), 'codestyle-blocked-'));
    _createdDirs.push(extDir);
    writeProject(extDir, {
      'package.json': JSON.stringify({
        name: 'fixture-external',
        private: true,
        type: 'module',
        main: 'src/index.js',
      }),
      'src/index.js': "export const version = '1.0.0';\n",
      'knip.json': JSON.stringify({ignore: ['eslint.config.js']}),
    });
    const result = codestyle(extDir, ['--check', '--report', 'out']);
    assert.equal(result.status, 2);
    const {index, entries} = readIndex(extDir);
    assert.equal(index.tools.length, 4);
    assert.deepEqual(Object.keys(entries), ['knip', 'eslint', 'jscpd', 'knip-production']);
    const {message: eslintMessage, ...eslintShape} = entries.eslint;
    assert.deepEqual(eslintShape, {tool: 'eslint', status: 'error', exitCode: null, findings: null, report: null});
    assert.ok(typeof eslintMessage === 'string' && eslintMessage.length > 0);
  });
});
