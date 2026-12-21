import {existsSync, readFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import {dirname, join} from 'node:path';

const ownRequire = createRequire(import.meta.url);
const JS_FORMATS = 'javascript,jsx,typescript,tsx';

/**
 * @param {string} file
 * @returns {*} parsed JSON, or null when the file does not exist
 */
export function readJson(file) {
  return existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : null;
}

/**
 * Find an installed package's bin script. knip exports no package.json, so the manifest is found by
 * walking up from the resolved entry.
 * @param {Function} requireFrom - a require created for the directory to resolve from
 * @param {string} pkg
 * @param {string} binName
 * @returns {string} absolute path of the bin script
 */
export function resolveBin(requireFrom, pkg, binName) {
  let dir = dirname(requireFrom.resolve(pkg));
  while (readJson(join(dir, 'package.json'))?.name !== pkg) {
    const parent = dirname(dir);
    if (parent === dir) {
      throw new Error(`cannot find the package.json of ${pkg}`);
    }
    dir = parent;
  }
  const {bin} = readJson(join(dir, 'package.json'));
  return join(dir, typeof bin === 'string' ? bin : bin[binName]);
}

/**
 * Count every issue in a knip json report: each row's issue arrays; `owners` is metadata, not an issue.
 * @param {Object} data - parsed knip JSON report
 * @returns {number}
 */
export function countKnip(data) {
  return data.issues.reduce((sum, row) => sum + Object.entries(row)
    .filter(([key, value]) => key !== 'owners' && Array.isArray(value))
    .reduce((rowSum, [, value]) => rowSum + value.length, 0), 0);
}

/**
 * Build the ESLint run entry.
 * @param {Object} options
 * @param {boolean} options.check
 * @param {Array} options.extra
 * @param {string|null} options.reportDir
 * @param {string} options.cwd
 * @returns {Object}
 */
function eslintRun({check, extra, reportDir, cwd}) {
  let bin;
  try {
    bin = resolveBin(createRequire(join(cwd, 'package.json')), 'eslint', 'eslint');
  } catch(error) {
    return {
      tool: 'eslint',
      blocked: {message: `cannot resolve eslint from ${cwd}: ${error.message}`},
    };
  }
  const args = [
    ...check ? [] : ['--fix'],
    '--max-warnings',
    '0',
    ...reportDir ? ['--format', 'json', '--output-file', join(reportDir, 'eslint.json')] : [],
    ...extra,
    '.',
  ];
  return {
    tool: 'eslint',
    bin,
    args,
    report: 'eslint.json',
    /**
     * Count ESLint findings from the parsed JSON report.
     * @param {Array} data - parsed eslint.json results array
     * @returns {number}
     */
    count(data) {
      return data.reduce((sum, r) => sum + r.errorCount + r.warningCount, 0);
    },
  };
}

/**
 * Build the jscpd run entry.
 * @param {Object} options
 * @param {string|null} options.reportDir
 * @returns {Object}
 */
function jscpdRun({reportDir}) {
  let bin;
  try {
    bin = resolveBin(ownRequire, 'jscpd', 'jscpd');
  } catch(error) {
    return {
      tool: 'jscpd',
      blocked: {message: `cannot resolve jscpd: ${error.message}`},
    };
  }
  const reporterArgs = reportDir ?
    ['--reporters', 'json', '--output', join(reportDir, 'jscpd')] :
    ['--reporters', 'console'];
  const args = [
    '--format',
    JS_FORMATS,
    ...reporterArgs,
    '.',
    '--exit-code=1',
  ];
  return {
    tool: 'jscpd',
    bin,
    args,
    report: 'jscpd/jscpd-report.json',
    /**
     * Count jscpd findings from the parsed JSON report.
     * @param {Object} data - parsed jscpd-report.json
     * @returns {number}
     */
    count(data) {
      return data.statistics.total.clones;
    },
  };
}

/**
 * Build a knip run entry.
 * @param {Object} options
 * @param {boolean} [options.check]
 * @param {string|null} options.reportDir
 * @param {boolean} options.production
 * @returns {Object}
 */
function knipRun({check, reportDir, production}) {
  const tool = production ? 'knip-production' : 'knip';
  let bin;
  try {
    bin = resolveBin(ownRequire, 'knip', 'knip');
  } catch(error) {
    return {
      tool,
      blocked: {message: `cannot resolve knip: ${error.message}`},
    };
  }
  const args = [
    ...production ? ['--production'] : [],
    ...!check && !production ? ['--fix'] : [],
    ...reportDir ? ['--reporter', 'json', '--output-file', `json=${join(reportDir, `${tool}.json`)}`] : [],
  ];
  return {
    tool,
    bin,
    args,
    report: `${tool}.json`,
    // In autofix mode, knip's JSON report lists issues it just fixed (no isFixed marker in JSON
    // output). Record findings: null so the index does not miscount already-fixed issues.
    count: check || production ? countKnip : null,
  };
}

/**
 * Plan the tool invocations for one run, in execution order.
 * @param {Object} options
 * @param {boolean} options.check - check-only; no tool writes
 * @param {Array} options.extra - arguments after `--`, passed to ESLint
 * @param {string|null} options.reportDir - absolute directory for native reports, or null
 * @param {string} options.cwd - consumer project root
 * @returns {Array} runs of shape {tool, bin, args, report, count} or a blocked {tool, blocked}
 */
export function planRuns({check, extra, reportDir, cwd}) {
  return [
    knipRun({check, reportDir, production: false}),
    eslintRun({check, extra, reportDir, cwd}),
    jscpdRun({reportDir}),
    knipRun({reportDir, production: true}),
  ];
}
