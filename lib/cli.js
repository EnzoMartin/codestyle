import {spawnSync} from 'node:child_process';
import {mkdirSync, readFileSync, writeFileSync} from 'node:fs';
import {join, resolve} from 'node:path';
import {parseArgs} from 'node:util';
import {planRuns} from './tools.js';

export const USAGE = 'Usage: codestyle [--check] [--report <dir>] [-- <extra ESLint arguments>]';

/**
 * Map one tool's exit code to the runner contract: 0 clean, 1 findings, anything else (or a signal) error.
 * @param {number|null} status
 * @returns {string} 'clean', 'findings' or 'error'
 */
export function classify(status) {
  if (status === 0) {
    return 'clean';
  }
  return status === 1 ? 'findings' : 'error';
}

/**
 * Parse the argv array into options. Splits at the first `--` for extra ESLint arguments.
 * Unknown options or positional arguments print the parser's error message and the usage line,
 * then exit 2. Relative `--report` resolves against cwd.
 * @param {Array} argv
 * @param {string} cwd
 * @returns {Object} {check, extra, reportDir} or {error}
 */
function parseOptions(argv, cwd) {
  const sepIndex = argv.indexOf('--');
  const optionsPart = sepIndex === -1 ? argv : argv.slice(0, sepIndex);
  const extra = sepIndex === -1 ? [] : argv.slice(sepIndex + 1);

  try {
    const {values} = parseArgs({
      args: optionsPart,
      allowPositionals: false,
      options: {
        check: {type: 'boolean', default: false},
        report: {type: 'string'},
      },
    });
    return {
      check: values.check,
      extra,
      reportDir: values.report ? resolve(cwd, values.report) : null,
    };
  } catch(error) {
    return {error: error.message};
  }
}

/**
 * Execute one planned run and return the index entry.
 * @param {Object} run
 * @param {Object} context
 * @param {string} context.cwd
 * @param {string|null} context.reportDir
 * @returns {Object}
 */
function execute(run, {cwd, reportDir}) {
  if (run.blocked) {
    console.error(run.blocked.message);
    const {message} = run.blocked;
    return {tool: run.tool, status: 'error', exitCode: null, findings: null, report: null, message};
  }

  const child = spawnSync(process.execPath, [run.bin, ...run.args], {cwd, stdio: 'inherit'});

  if (child.error || child.signal) {
    const message = child.error ? child.error.message : `killed by signal ${child.signal}`;
    console.error(`${run.tool}: ${message}`);
    return {tool: run.tool, status: 'error', exitCode: null, findings: null, report: null, message};
  }

  const exitCode = child.status;
  const status = classify(exitCode);

  if (reportDir && run.report && status !== 'error') {
    const reportPath = join(reportDir, run.report);
    try {
      const parsed = JSON.parse(readFileSync(reportPath, 'utf8'));
      const findings = run.count ? run.count(parsed) : null;
      return {tool: run.tool, status, exitCode, findings, report: reportPath};
    } catch(err) {
      const message = `${run.tool}: report missing or unparsable: ${err.message}`;
      console.error(message);
      return {tool: run.tool, status: 'error', exitCode, findings: null, report: null, message};
    }
  }

  const report = run.report && reportDir ? join(reportDir, run.report) : null;
  return {tool: run.tool, status, exitCode, findings: null, report};
}

/**
 * Aggregate results per the runner contract: 2 on any error, 1 on any finding, else 0.
 * @param {Array} results
 * @returns {number}
 */
function aggregate(results) {
  const statuses = results.map((r) => r.status);
  if (statuses.some((s) => s === 'error')) {
    return 2;
  }
  if (statuses.some((s) => s === 'findings')) {
    return 1;
  }
  return 0;
}

/**
 * Write codestyle-report.json.
 * @param {Object} params
 * @param {Object} params.options
 * @param {Array} params.results
 * @param {number} params.exitCode
 */
function writeIndex({options, results, exitCode}) {
  const index = {
    mode: options.check ? 'check' : 'fix',
    exitCode,
    tools: results,
  };
  writeFileSync(join(options.reportDir, 'codestyle-report.json'), JSON.stringify(index, null, 2));
}

/**
 * Print one summary line per tool to stdout.
 * Format: `<tool>: <status>[ (<N> findings)][ -> <report>]`
 * @param {Array} results
 */
function printSummary(results) {
  for (const entry of results) {
    let line = `${entry.tool}: ${entry.status}`;
    if (entry.findings !== null) {
      line += ` (${entry.findings} findings)`;
    }
    if (entry.report !== null) {
      line += ` -> ${entry.report}`;
    }
    console.log(line);
  }
}

/**
 * Run every planned tool and return the exit code: 0 clean, 1 findings remain, 2 a tool could not
 * run or the arguments were invalid. Every tool runs even when an earlier one fails.
 * @param {Array} argv - arguments after the command name
 * @param {string} cwd - consumer project root
 * @returns {number}
 */
export function main(argv, cwd) {
  const options = parseOptions(argv, cwd);
  if (options.error) {
    console.error(`${options.error}\n${USAGE}`);
    return 2;
  }
  if (options.reportDir) {
    mkdirSync(options.reportDir, {recursive: true});
  }
  const results = planRuns({...options, cwd}).map((run) => execute(run, {cwd, reportDir: options.reportDir}));
  const exitCode = aggregate(results);
  if (options.reportDir) {
    writeIndex({options, results, exitCode});
    printSummary(results);
  }
  return exitCode;
}
