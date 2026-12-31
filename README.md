# enzo-codestyle

Shared static analysis for JavaScript, TypeScript and Python: ESLint flat-config presets, canonical knip and jscpd scripts, and a ruff base config.

## JavaScript and TypeScript

### Install

```
npm install --save-dev enzo-codestyle eslint knip jscpd
```

`eslint`, `knip` and `jscpd` are peer dependencies: your project lists them itself, so your scripts call the versions you installed, and knip credits the `knip` and `jscpd` commands your scripts run instead of reporting them as unlisted binaries.

`typescript` is a required peer (`>=5.0.0 <6.1.0`); npm installs a compatible version when your project has none, and refuses to install beside TypeScript 7. The upper bound exists because `eslint-plugin-sonarjs` (in the base preset) loads TypeScript through `ts-api-utils`, which crashes at load time with TypeScript 7, and `typescript-eslint` also only declares support below 6.1. The range widens when both packages support TypeScript 7. The npm package takes a new major version for each ESLint major it moves to; an ESLint breaking change is what triggers a codestyle major, and ESLint is never held back.

### Configure

Create `eslint.config.js` at your project root and spread the presets that apply. If your `package.json` does not say `"type": "module"`, name the file `eslint.config.mjs`; the presets are ES modules.

```js
import {join} from 'node:path';
import base from 'enzo-codestyle/base';
import react from 'enzo-codestyle/react';
import scripts from 'enzo-codestyle/scripts';
import typescript from 'enzo-codestyle/typescript';
import {includeIgnoreFile} from 'eslint/config';

export default [
  includeIgnoreFile(join(import.meta.dirname, '.gitignore')),
  ...base,
  ...react,
  ...typescript,
  ...scripts(['bin/**', 'scripts/**']),
];
```

ESLint does not read `.gitignore` by itself, while knip, jscpd and ruff do. The `includeIgnoreFile` line keeps `lint` out of local folders that CI never sees. The presets also skip `dist`, `build`, `coverage` and `docs` folders at any depth. knip and jscpd do not read the presets, so a project with scripts in `docs` excludes them there too: `"ignore": ["docs/**"]` in both `knip.json` and `.jscpd.json`.

Spread only the presets your project uses:

- `base` — all JavaScript.
- `jsx` — JSX layout and accessibility rules, for JSX without React. It declares the `h` and `Fragment` names that a bundler injects.
- `react` — React component and hook rules; includes `jsx`. Its hook and component rules also check `.js` and `.ts` files, where custom hooks live.
- `typescript` — TypeScript.
- `scripts(files)` — lets the command-line programs you name print, read their environment, exit and block.

Add your own rules only for what is specific to the project, such as its import boundaries. A setting that two projects repeat belongs in the presets.

`typescript` must come after `base`, and a project with `.tsx` files that uses `react` must also use `typescript`.

#### TypeScript files outside `tsconfig.json`

The `typescript` preset uses type information, so every `.ts` and `.tsx` file must belong to a `tsconfig.json`. ESLint reports "was not found by the project service" for a file that none includes, such as a script or a tool's config file. Fix it in one of two ways:

- **A folder of scripts:** add a `tsconfig.json` in that folder that includes them, or include the folder in the main one.
- **A few config files:** name them in your own `eslint.config.js`, after the presets:

  ```js
  {
    files: ['**/*.ts'],
    languageOptions: {
      parserOptions: {
        projectService: {allowDefaultProject: ['*.config.ts']},
        tsconfigRootDir: import.meta.dirname,
      },
    },
  },
  ```

  A file listed there must not be in a `tsconfig.json` too, and the pattern cannot contain `**`.

#### Restricted-syntax guard

If your own config adds `no-restricted-syntax` for JSX files, spread the preset's `domRestrictedSyntax` into it:

```js
import base from 'enzo-codestyle/base';
import react, {domRestrictedSyntax} from 'enzo-codestyle/react';

export default [
  ...base,
  ...react,
  {
    files: ['src/**/*.{jsx,tsx}'],
    rules: {
      'no-restricted-syntax': [
        'error',
        ...domRestrictedSyntax,
        {selector: 'WithStatement', message: 'Your own selector and message.'},
      ],
    },
  },
];
```

A later flat-config entry for a rule completely replaces an earlier one for all files it matches, so omitting the spread silently drops the imperative-DOM and `innerHTML` guards the preset provides.

### Scripts

Copy `lint` and `lint:check` from this repository's [`package.json`](https://github.com/EnzoMartin/codestyle/blob/master/package.json) into yours, unchanged.

Run `npm run lint` locally: it applies every fixer. `lint:check` is for CI only: it runs the same rules without fixing and fails on any finding.

- `lint` runs knip first, because knip's fixer removes `export` keywords and dependencies, which can leave code that ESLint then reformats or reports as unused. ESLint runs last, so `lint` exits with ESLint's code: knip's remaining findings and jscpd's clones are printed but do not fail `lint`, though a broken knip or jscpd config does. `lint:check` fails on them.
- `knip --production` analyses production code only, so an export used only by tests is reported there.
- `&&` works in the shell npm uses on every platform. `lint:check` stops at the first failing tool; fix it and run again.
- `--format` limits jscpd to JavaScript and TypeScript. Without it, jscpd also scans Markdown, YAML and every other format it knows.
- `--cross-formats js-ts` compares JavaScript, JSX, TypeScript and TSX with one another. This catches code copied from a `.js` file into a `.ts` file, even when the copy adds type annotations. Without it, jscpd does not even compare `.js` files with `.jsx` files.

### knip

`npm run lint` applies knip's fixes: it removes unused exports, types, dependencies and catalog entries. It never deletes files. Declare anything knip cannot see in your `knip.json`:

```json
{
  "entry": ["src/index.js!", "migrations/*.js!"],
  "ignoreDependencies": ["my-runtime-pkg"]
}
```

The `!` marks an entry as production code. `lint:check` also runs `knip --production`, which ignores entries without it and then reports what only they import as unused.

knip follows imports, so three things need declaring:

- **Files loaded at runtime**, such as db-migrate migrations: list them in `entry`. Otherwise `lint:check` reports them as unused files.
- **Packages resolved by name at runtime:** list them in `ignoreDependencies`. Otherwise autofix removes them from `package.json`.
- **Exports that other projects import:** list the file in `entry`, unless `exports` in your `package.json` already points to it. Otherwise autofix removes the `export` keyword.

### Duplication

Copy this repository's [`.jscpd.json`](https://github.com/EnzoMartin/codestyle/blob/master/.jscpd.json) to your project root. Without it, jscpd uses its own defaults.

**Run from inside a git checkout.** jscpd honours `.gitignore` only inside a git repository; outside one it also scans `node_modules`.

## Python

The ruff base is a plain file in this repository, `ruff/ruff.base.toml`. ruff's `extend` takes a file path, not a package, so a Python project commits a copy of it.

### Install

Install jscpd and the ruff version that `required-version` names in [`ruff/ruff.base.toml`](https://github.com/EnzoMartin/codestyle/blob/master/ruff/ruff.base.toml). Any other version stops with an error.

```
pip install ruff==<version> jscpd
```

### Configure

Copy the base from the release you adopt, with that release's tag in place of `v<version>`:

```
curl -fsSL --create-dirs -o .codestyle/ruff.base.toml "https://raw.githubusercontent.com/EnzoMartin/codestyle/v<version>/ruff/ruff.base.toml"
```

Add a `ruff.toml` at your project root with the `extend` line, then any local settings beneath it:

```toml
extend = ".codestyle/ruff.base.toml"
extend-exclude = ["vendor"]
```

Commit both files. Without the copy, ruff fails with "Failed to load extended configuration", including in the editor. To update, copy the file again from a newer release tag and commit the change.

### Commands

Locally (autofix):

```
ruff check --fix --exit-zero .
ruff format .
jscpd --format python .
```

`--exit-zero` lets the fix pass finish so that `ruff format` runs after it; `ruff check .` shows what remains.

In CI (check only):

```
ruff check .
ruff format --check .
jscpd --format python --exit-code=1 .
```

A repository with both languages runs both sets. Each jscpd run scans only its own languages, so their scopes never overlap.

### Editor

Point the VS Code ruff extension at the virtual environment's Python executable so the editor uses the same pinned ruff as CI. Set `ruff.interpreter` in your workspace `settings.json`:

```json
{
  "ruff.interpreter": ["/path/to/your/venv/bin/python"]
}
```

A ruff bundled in an editor extension can be a different version with a different rule set, so the editor and CI would then disagree.

## Maintainers

Releases publish to npm through GitHub Actions with trusted publishing. Publish a GitHub release tagged `v<version>`, matching `version` in `package.json` (for example `v8.0.0`). The same tag is the ref Python projects copy `ruff/ruff.base.toml` from.

The release fails if the tag and `version` differ.

Before the first release:

1. Create the GitHub environment `npm` in this repository's settings.
2. On npmjs.com, open the settings of `enzo-codestyle` and add a trusted publisher for workflow file `release.yml` and environment `npm`. Under "Allowed actions", also allow `npm publish`; by default npm allows only `npm stage publish`.
3. Publish the release within two days. npm checks the configuration only on its first successful publish. An unused one expires, and has to be deleted and created again.
