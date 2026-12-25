/**
 * Lets command-line programs print, read their environment, exit with a status and block.
 *
 * @param {string[]} files - Globs of the programs, such as `scripts/**`.
 * @returns {import('eslint').Linter.Config[]} Spread it after the other presets.
 */
export default function scripts(files) {
  return [
    {
      files,
      rules: {
        'n/no-process-env': 'off',
        'n/no-process-exit': 'off',
        'n/no-sync': 'off',
        'no-console': 'off',
      },
    },
  ];
}
