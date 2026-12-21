# enzo-codestyle

Shared static analysis for JavaScript, TypeScript and Python. Ships ESLint flat-config presets and a `codestyle` command that runs every applicable tool against the consumer's own configs — autofix by default, `--check` for CI.

## JavaScript and TypeScript

### Install

```
npm install --save-dev enzo-codestyle eslint
```

`typescript` is a required peer (`>=5.0.0 <6.1.0`); npm installs a compatible version when your project has none, and refuses to install beside TypeScript 7. The upper bound exists because `eslint-plugin-sonarjs` (in the base preset) loads TypeScript through `ts-api-utils`, which crashes at load time with TypeScript 7, and `typescript-eslint` also only declares support below 6.1. The range widens when both packages support TypeScript 7. The npm package takes a new major version for each ESLint major it moves to; an ESLint breaking change is what triggers a codestyle major, and ESLint is never held back.

### Configure

Create `eslint.config.js` at your project root and spread the presets that apply:

```js
import base from 'enzo-codestyle/base';
import react from 'enzo-codestyle/react';         // JSX files
import typescript from 'enzo-codestyle/typescript'; // TypeScript files

export default [
  ...base,
  ...react,
  ...typescript,
  {
    // project-specific overrides
    files: ['bin/**', 'scripts/**'],
    rules: { 'no-console': 'off' },
  },
];
```

Spread only the presets your project uses. `base` covers all JavaScript; add `react` for JSX and `typescript` for TypeScript. `typescript` must come after `base`, and a project with `.tsx` files that uses `react` must also use `typescript`.

#### Restricted-syntax guard

If your own config adds `no-restricted-syntax` for JSX files, spread the preset's `domRestrictedSyntax` into it:

```js
import base from 'enzo-codestyle/base';
import react, { domRestrictedSyntax } from 'enzo-codestyle/react';

export default [
  ...base,
  ...react,
  {
    files: ['src/**/*.{jsx,tsx}'],
    rules: {
      'no-restricted-syntax': [
        'error',
        ...domRestrictedSyntax,
        { selector: 'WithStatement', message: 'Your own selector and message.' },
      ],
    },
  },
];
```

A later flat-config entry for a rule completely replaces an earlier one for all files it matches, so omitting the spread silently drops the imperative-DOM and `innerHTML` guards the preset provides.

### Scripts

```json
{
  "scripts": {
    "lint": "codestyle",
    "lint:check": "codestyle --check"
  }
}
```

Run `npm run lint` locally. `lint:check` is for CI only — it runs the same tools and rules without applying fixes.

### knip

knip runs automatically. `codestyle` applies its fixes: it removes unused exports, types, dependencies and catalog entries. It never deletes files. Declare anything knip cannot see in your `knip.json`:

```json
{
  "entry": ["migrations/*.js"],
  "ignoreDependencies": ["my-runtime-pkg"],
  "ignoreExportsUsedInFile": true
}
```

Three things knip's import graph cannot see on its own, so autofix deletes them on the next run if they are not declared:

- **Files loaded at runtime** (not imported), such as db-migrate migrations — declare them as `entry`.
- **Packages resolved by name at runtime** rather than through a static import — declare them in `ignoreDependencies`.
- **Exports that are a public API or are used only in their own file** — cover them with `ignoreExportsUsedInFile`, or by marking the file as an entry.

## Python

### Install

```
pip install enzo-codestyle
```

### Configure

Add a `ruff.toml` at your project root with the `extend` line, then add any local overrides beneath it:

```toml
extend = ".codestyle/ruff.base.toml"

[lint]
ignore = ["E501"]
```

Then run `codestyle` once to write the base copy and commit both files:

```
codestyle
git add ruff.toml .codestyle/ruff.base.toml
```

`.codestyle/ruff.base.toml` must stay committed. Committing it means the editor and CI work before anything is installed, and `codestyle --check` fails when the copy has drifted from the installed package. Without the copy, ruff fails with "Failed to load extended configuration" — including in the editor.

### Editor

Point the VS Code ruff extension at the virtual environment's Python executable so the editor uses the same pinned ruff as the command. Set `ruff.interpreter` in your workspace `settings.json`:

```json
{
  "ruff.interpreter": ["/path/to/your/venv/bin/python"]
}
```

A ruff bundled in an editor extension can be a different version with a different rule set, so the editor and CI would then disagree. Using the venv's ruff in both keeps them in sync.

## Duplication

Both the npm and PyPI packages run jscpd. Run both commands in a repository that uses both languages. Each package scans only its own language (JavaScript/TypeScript for npm; Python for PyPI), so both always run and their scopes never overlap. Without an explicit `--format`, jscpd would also scan Markdown, YAML and every other format it recognises.

jscpd discovers an optional `.jscpd.json` at the project root. The package ships no jscpd config; without this file jscpd uses its defaults. The calibrated values that catch the smallest audited literal clone are:

```json
{
  "minTokens": 45,
  "minLines": 5
}
```

**Run from inside a git checkout.** jscpd honours `.gitignore` only inside a git repository. Run `codestyle` from the directory that holds your tool configs (ruff.toml, eslint.config.js), which must be inside a git checkout.

## Command reference

```
codestyle [--check] [--report <dir>] [-- <extra>]
```

Without `--check`, every tool's fixer runs; the command exits 0 when no finding remains after fixes. With `--check`, no source or config file is modified; `--report` writes the report directory, and ruff may also write `.ruff_cache/`. Arguments after `--` pass through to ESLint (npm) or `ruff check` (PyPI). The command takes no positional arguments and has no `--help`.

### Exit codes

| Code | Meaning |
|------|---------|
| 0 | No findings remain |
| 1 | At least one tool reported a finding |
| 2 | At least one tool could not run, arguments are invalid, or (with `--report`) a tool's report is missing or unparsable |

**Detection limit without `--report`:** when a tool exits with code 1 and writes no report, the run exits 1, not 2. Only `--report` detects the missing report and records an error entry. Without it, jscpd's exit 1 on a malformed `.jscpd.json` is indistinguishable from a findings run.

### Tool order

**npm package:** knip (with `--fix` in autofix) → ESLint → jscpd → knip `--production` (report-only).

**PyPI package:** ruff-base (writes or compares the base copy) → ruff-check → ruff-format → jscpd.

### Report index

With `--report <dir>`, each tool's native JSON report is written under `<dir>` and an index `codestyle-report.json` is written there too.

Index shape:

```json
{
  "mode": "check",
  "exitCode": 1,
  "tools": [
    { "tool": "eslint", "status": "findings", "exitCode": 1, "findings": 3, "report": "/abs/path/eslint.json" },
    { "tool": "knip-production", "status": "clean", "exitCode": 0, "findings": 0, "report": "/abs/path/knip-production.json" }
  ]
}
```

- `mode`: `"fix"` or `"check"`.
- `exitCode`: the command's exit code (0, 1 or 2).
- Each tool entry: `tool`, `status` (`"clean"`, `"findings"` or `"error"`), `exitCode`, `findings`, `report` (absolute path).
- Error entries add a `message` field. A tool killed by a signal records `exitCode: null`.
- `findings` is `null` when no `--report` was given, when the tool errored, or in these specific cases regardless of `--report`: ruff-base (always), ruff-format in autofix, and npm knip in autofix (the fixed count cannot be derived from the report).
- ruff-base runs no process, so its `exitCode` is always `null`.

## Maintainers

Release is through GitHub Actions using trusted publishing. The two packages have independent version lines (npm tracks ESLint majors; PyPI pins ruff) and are released independently by publishing a GitHub release with a per-package tag:

- a release tagged `npm-v<version>` runs the npm publish job (e.g. `npm-v8.1.0`).
- a release tagged `pypi-v<version>` runs the PyPI publish job (e.g. `pypi-v1.1.0`).

Before the first release:

1. Register the npm trusted publisher for `enzo-codestyle` against workflow file `release.yml` and GitHub environment `npm`.
2. Register a PyPI pending publisher for `enzo-codestyle` against workflow file `release.yml` and GitHub environment `pypi`.
3. Create both GitHub environments (`npm` and `pypi`) in this repository's settings.

npm does not validate the trusted-publisher configuration when it is saved; a new configuration must be exercised within two days.
