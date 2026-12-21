"""End-to-end tests for the Python codestyle runner.

Spawns 'python -m enzo_codestyle' against temp projects using the installed package.
sys.executable is the venv Python that has enzo_codestyle installed.
"""

import json
import subprocess
import sys
import tempfile
import unittest
from importlib.resources import files
from pathlib import Path

PYTHON = sys.executable

# The installed package's bundled ruff base config (read once at import time).
_PACKAGE_RUFF_BYTES = files("enzo_codestyle").joinpath("ruff.toml").read_bytes()

# The ruff.toml line that links the project to the base copy.
EXTEND_LINE = 'extend = ".codestyle/ruff.base.toml"\n'

# A 30-line function body, free of ruff findings. The same body placed in two
# Python files triggers a jscpd clone; in two .js files it stays invisible to
# the PyPI runner because '--format python' limits scanning to Python files only.
_CLONE_BODY = """\
def process_data(items):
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
        return {"sum": 0, "avg": 0.0, "count": 0, "min": None, "max": None, "items": []}
    average = running_total / running_count
    spread = running_max - running_min
    lower = [v for v in result if v < average]
    upper = [v for v in result if v >= average]
    percentile_50 = (running_min + running_max) / 2
    return {
        "sum": running_total,
        "avg": average,
        "count": running_count,
        "min": running_min,
        "max": running_max,
        "spread": spread,
        "lower": lower,
        "upper": upper,
        "p50": percentile_50,
        "items": result,
    }
"""


def _write_base_copy(cwd: Path) -> None:
    """Write the installed ruff.toml bytes to .codestyle/ruff.base.toml in cwd."""
    copy_path = cwd / ".codestyle" / "ruff.base.toml"
    copy_path.parent.mkdir(parents=True, exist_ok=True)
    copy_path.write_bytes(_PACKAGE_RUFF_BYTES)


def _run(cwd: Path, args: list, env: dict | None = None) -> subprocess.CompletedProcess:
    """Spawn 'python -m enzo_codestyle' in cwd and return the result."""
    return subprocess.run(
        [PYTHON, "-m", "enzo_codestyle", *args],
        cwd=cwd,
        capture_output=True,
        text=True,
        timeout=120,
        env=env,
    )


def _read_index(cwd: Path, report: str = "out") -> tuple:
    """Read codestyle-report.json; return (index_dict, {tool_name: entry})."""
    data = json.loads((cwd / report / "codestyle-report.json").read_text(encoding="utf-8"))
    return data, {e["tool"]: e for e in data["tools"]}


class TestCli(unittest.TestCase):
    """
    Runner contract assertions for 'python -m enzo_codestyle'.
    Runner contract: see the "Command reference" section in README.md.
    """

    def test_autofix_removes_unused_import_writes_base_copy_exits_0(self):
        # Positive control for test_check_does_not_rewrite_source_exits_1.
        with tempfile.TemporaryDirectory() as d:
            cwd = Path(d)
            (cwd / "ruff.toml").write_text(EXTEND_LINE)
            (cwd / "a.py").write_text("import os\nx = 1\n")

            result = _run(cwd, [])

            self.assertEqual(result.returncode, 0)
            self.assertEqual((cwd / "a.py").read_text(encoding="utf-8"), "x = 1\n")
            self.assertEqual(
                (cwd / ".codestyle" / "ruff.base.toml").read_bytes(),
                _PACKAGE_RUFF_BYTES,
            )

    def test_check_does_not_rewrite_source_exits_1(self):
        # --check: source is not rewritten, exit 1 when a fixable finding exists.
        with tempfile.TemporaryDirectory() as d:
            cwd = Path(d)
            (cwd / "ruff.toml").write_text(EXTEND_LINE)
            _write_base_copy(cwd)
            (cwd / "a.py").write_text("import os\nx = 1\n")

            result = _run(cwd, ["--check"])

            self.assertEqual(result.returncode, 1)
            self.assertEqual((cwd / "a.py").read_text(encoding="utf-8"), "import os\nx = 1\n")

    def test_check_reports_drifted_base_copy_as_finding_and_autofix_restores_it(self):
        # Positive control: a fresh base copy gives --check exit 0.
        # Then: a drifted copy gives --check exit 1 with ruff-base status 'findings'.
        # Then: autofix restores the copy byte-equal to the installed package's ruff.toml.
        #
        # Mutation 2 (skip byte comparison in check mode) refutes this test (re-run 2026-12-21,
        # drift now uses appended comment instead of value replacement):
        #   FAIL: test_check_reports_drifted_base_copy_as_finding_and_autofix_restores_it
        #   AssertionError: 0 != 1
        #   Ran 1 test in 0.541s
        #   FAILED (failures=1)
        with tempfile.TemporaryDirectory() as d:
            cwd = Path(d)
            (cwd / "ruff.toml").write_text(EXTEND_LINE)
            (cwd / "a.py").write_text("x = 1\n")

            # Positive control: autofix on a clean project exits 0.
            first = _run(cwd, [])
            self.assertEqual(first.returncode, 0)

            # Positive control: --check on a fresh copy exits 0.
            check_first = _run(cwd, ["--check"])
            self.assertEqual(check_first.returncode, 0)

            # Drift the copy by appending a comment line; this is independent of any threshold
            # value so recalibration can never silently disable the test.
            copy_path = cwd / ".codestyle" / "ruff.base.toml"
            copy_path.write_bytes(copy_path.read_bytes() + b"\n# drift marker\n")

            # --check with --report to read the ruff-base entry.
            check_drifted = _run(cwd, ["--check", "--report", "out"])
            self.assertEqual(check_drifted.returncode, 1)

            _, entries = _read_index(cwd, "out")
            self.assertEqual(entries["ruff-base"]["status"], "findings")

            # Autofix restores the copy byte-equal to the installed package's ruff.toml.
            restore = _run(cwd, [])
            self.assertEqual(restore.returncode, 0)
            self.assertEqual(copy_path.read_bytes(), _PACKAGE_RUFF_BYTES)

    def test_consumer_excludes_honoured_because_ruff_runs_without_config(self):
        # With extend-exclude = ["docs"], docs/b.py is excluded and --check exits 0.
        # Positive control: without extend-exclude, the unused import in docs/ is a finding.
        #
        # Mutation 1 (pass --config to ruff check) refutes this test:
        #   FAIL: test_consumer_excludes_honoured_because_ruff_runs_without_config
        #   AssertionError: 1 != 0
        #   Ran 10 tests in 3.734s
        #   FAILED (failures=1)
        with tempfile.TemporaryDirectory() as d_no_exclude:
            cwd = Path(d_no_exclude)
            (cwd / "ruff.toml").write_text(EXTEND_LINE)
            _write_base_copy(cwd)
            (cwd / "docs").mkdir()
            (cwd / "docs" / "b.py").write_text("import os\nx = 1\n")
            (cwd / "a.py").write_text("x = 1\n")

            without_exclude = _run(cwd, ["--check"])
            self.assertEqual(without_exclude.returncode, 1)

        with tempfile.TemporaryDirectory() as d:
            cwd = Path(d)
            (cwd / "ruff.toml").write_text(EXTEND_LINE + 'extend-exclude = ["docs"]\n')
            (cwd / "a.py").write_text("x = 1\n")

            # Autofix creates the base copy; no docs/ yet, so the mutated --config path
            # cannot fix docs/ before we plant the finding.
            setup = _run(cwd, [])
            self.assertEqual(setup.returncode, 0)

            # Plant the finding after the base copy is written.
            (cwd / "docs").mkdir()
            (cwd / "docs" / "b.py").write_text("import os\nx = 1\n")

            check = _run(cwd, ["--check"])
            self.assertEqual(check.returncode, 0)

    def test_missing_or_unlinked_ruff_config_exits_2(self):
        # A ruff config without the extend link, or no ruff config at all, exits 2
        # in both autofix and --check, with the extend hint in stderr.
        with tempfile.TemporaryDirectory() as d:
            cwd = Path(d)
            (cwd / "ruff.toml").write_text("line-length = 200\n")
            (cwd / "a.py").write_text("x = 1\n")

            fix_unlinked = _run(cwd, [])
            self.assertEqual(fix_unlinked.returncode, 2)
            self.assertIn('extend = ".codestyle/ruff.base.toml"', fix_unlinked.stderr)

            check_unlinked = _run(cwd, ["--check"])
            self.assertEqual(check_unlinked.returncode, 2)
            self.assertIn('extend = ".codestyle/ruff.base.toml"', check_unlinked.stderr)

        with tempfile.TemporaryDirectory() as d:
            cwd = Path(d)
            (cwd / "a.py").write_text("x = 1\n")

            fix_no_config = _run(cwd, [])
            self.assertEqual(fix_no_config.returncode, 2)
            self.assertIn('extend = ".codestyle/ruff.base.toml"', fix_no_config.stderr)

            check_no_config = _run(cwd, ["--check"])
            self.assertEqual(check_no_config.returncode, 2)

    def test_dot_ruff_toml_governs_when_ruff_toml_also_present(self):
        # .ruff.toml takes precedence over ruff.toml (ruff's verified same-directory order).
        # With .ruff.toml lacking the extend link, both modes exit 2.
        # Positive control: ruff.toml alone with the extend link gives exit 0 (case 1 proves it).
        #
        # Mutation 4 (check ruff.toml before .ruff.toml) refutes this test:
        #   FAIL: test_dot_ruff_toml_governs_when_ruff_toml_also_present
        #   AssertionError: 0 != 2
        #   Ran 10 tests in 3.794s
        #   FAILED (failures=1)
        with tempfile.TemporaryDirectory() as d:
            cwd = Path(d)
            (cwd / "ruff.toml").write_text(EXTEND_LINE)
            (cwd / ".ruff.toml").write_text("line-length = 200\n")
            (cwd / "a.py").write_text("x = 1\n")

            result = _run(cwd, [])

            self.assertEqual(result.returncode, 2)

    def test_index_mode_exit_code_tool_order_and_field_set(self):
        # --report writes an index with mode, exitCode, tools in run order, and the base field set.
        # ruff-check.findings == 1 (F401 in a.py); ruff-format.findings == 1 (b.py); jscpd.findings == 0.
        #
        # Mutation 5 (write mode as "autofix" in check mode) refutes this test:
        #   FAIL: test_index_mode_exit_code_tool_order_and_field_set
        #   AssertionError: 'autofix' != 'check'
        #   Ran 12 tests in 4.074s
        #   FAILED (failures=1)
        with tempfile.TemporaryDirectory() as d:
            cwd = Path(d)
            (cwd / "ruff.toml").write_text(EXTEND_LINE)
            _write_base_copy(cwd)
            # a.py: one F401 (unused import), already formatted (blank line after import).
            (cwd / "a.py").write_text("import os\n\nx = 1\n")
            # b.py: lint-clean but unformatted (no spaces around =).
            (cwd / "b.py").write_text("x=1\n")

            result = _run(cwd, ["--check", "--report", "out"])

            self.assertEqual(result.returncode, 1)
            index, entries = _read_index(cwd, "out")

            self.assertEqual(index["mode"], "check")
            self.assertEqual(index["exitCode"], 1)
            self.assertEqual(list(entries.keys()), ["ruff-base", "ruff-check", "ruff-format", "jscpd"])

            expected_base_keys = {"tool", "status", "exitCode", "findings", "report"}
            for name, entry in entries.items():
                self.assertEqual(set(entry.keys()), expected_base_keys, name)

            self.assertEqual(entries["ruff-check"]["findings"], 1)
            self.assertEqual(entries["ruff-format"]["findings"], 1)
            self.assertEqual(entries["jscpd"]["findings"], 0)

    def test_duplicated_python_body_is_one_jscpd_clone_js_files_are_out_of_scope(self):
        # Two .py files with the same 30-line body: jscpd.findings == 1.
        # The same body as two .js files: jscpd.findings == 0, because
        # '--format python' limits scanning to Python files only.
        # The Python-clone case is the positive control for the JS-out-of-scope assertion.
        #
        # Mutation 3 (drop --format python) refutes this test:
        #   FAIL: test_duplicated_python_body_is_one_jscpd_clone_js_files_are_out_of_scope
        #   AssertionError: 2 != 0
        #   Ran 10 tests in 3.830s
        #   FAILED (failures=1)
        with tempfile.TemporaryDirectory() as d:
            cwd = Path(d)
            (cwd / "ruff.toml").write_text(EXTEND_LINE)
            _write_base_copy(cwd)
            (cwd / "alpha.py").write_text(_CLONE_BODY)
            (cwd / "beta.py").write_text(_CLONE_BODY.replace("def process_data(", "def process_data_beta("))

            _run(cwd, ["--check", "--report", "out"])

            _, entries = _read_index(cwd, "out")
            self.assertEqual(entries["jscpd"]["status"], "findings")
            self.assertEqual(entries["jscpd"]["findings"], 1)

        with tempfile.TemporaryDirectory() as d:
            cwd = Path(d)
            (cwd / "ruff.toml").write_text(EXTEND_LINE)
            _write_base_copy(cwd)
            (cwd / "a.py").write_text("x = 1\n")
            # Same body shape as the Python files but in JS; the PyPI runner scans only Python.
            js_body = "function processDataAlpha(items) {\n" + "  const x = items;\n" * 29 + "  return x;\n}\n"
            (cwd / "alpha.js").write_text(js_body)
            (cwd / "beta.js").write_text(js_body.replace("processDataAlpha", "processDataBeta"))

            _run(cwd, ["--check", "--report", "out"])

            _, entries_js = _read_index(cwd, "out")
            self.assertEqual(entries_js["jscpd"]["findings"], 0)

    def test_extra_args_reach_ruff_check(self):
        # Arguments after '--' are forwarded to ruff check unchanged.
        # E501 fires on the long line without '--ignore E501', and is suppressed with it.
        with tempfile.TemporaryDirectory() as d:
            cwd = Path(d)
            (cwd / "ruff.toml").write_text(EXTEND_LINE)
            _write_base_copy(cwd)
            long_line = 'x = "' + "a" * 150 + '"\n'
            (cwd / "a.py").write_text(long_line)

            check_only = _run(cwd, ["--check"])
            self.assertEqual(check_only.returncode, 1)

            with_ignore = _run(cwd, ["--check", "--", "--ignore", "E501"])
            self.assertEqual(with_ignore.returncode, 0)

    def test_unknown_option_exits_2_and_prints_usage_to_stderr(self):
        # An unrecognised option exits 2 (parse error → error message and usage line on stderr).
        with tempfile.TemporaryDirectory() as d:
            cwd = Path(d)
            result = _run(cwd, ["--nope"])
            self.assertEqual(result.returncode, 2)
            self.assertIn("Usage:", result.stderr)

    def test_unlinked_ruff_config_skips_ruff_tools_jscpd_runs(self):
        # autofix with no extend link: ruff-base exits error, ruff-check and ruff-format get
        # skip-message error entries, jscpd still runs, source is unchanged, no base copy written.
        # Positive control: autofix with valid extend link succeeds
        # (test_autofix_removes_unused_import_writes_base_copy_exits_0 proves it).
        #
        # Mutation 6 (write base copy before link check) refutes this test:
        #   FAIL: test_unlinked_ruff_config_skips_ruff_tools_jscpd_runs
        #   AssertionError: True is not false
        #   Ran 12 tests in 4.100s
        #   FAILED (failures=1)
        #
        # Mutation 7 (clear `requires` on ruff-check and ruff-format in tools.py) refutes this test:
        #   FAIL: test_unlinked_ruff_config_skips_ruff_tools_jscpd_runs
        #   AssertionError: 'x = 1\n' != 'import os\nx = 1\n'
        #   Ran 1 test in 0.218s
        #   FAILED (failures=1)
        with tempfile.TemporaryDirectory() as d:
            cwd = Path(d)
            (cwd / "ruff.toml").write_text("line-length = 200\n")
            (cwd / "a.py").write_text("import os\nx = 1\n")

            result = _run(cwd, ["--report", "out"])

            self.assertEqual(result.returncode, 2)
            self.assertFalse((cwd / ".codestyle" / "ruff.base.toml").exists())
            self.assertEqual((cwd / "a.py").read_text(encoding="utf-8"), "import os\nx = 1\n")
            _, entries = _read_index(cwd, "out")
            self.assertEqual(list(entries.keys()), ["ruff-base", "ruff-check", "ruff-format", "jscpd"])
            self.assertEqual(entries["ruff-base"]["status"], "error")
            self.assertEqual(entries["ruff-check"]["status"], "error")
            self.assertEqual(entries["ruff-format"]["status"], "error")
            self.assertIn("skipped", entries["ruff-check"]["message"])
            self.assertIn("skipped", entries["ruff-format"]["message"])
            self.assertIn("jscpd", entries)

    def test_malformed_jscpd_report_recorded_as_error_all_tools_present(self):
        # A malformed .jscpd.json makes the real jscpd exit 1 without writing its report.
        # The runner must record jscpd as error and still write the index with all four tools.
        #
        # Mutation 8 (drop OSError from report-read except clause in cli.py _execute) refutes this test:
        #   FAIL: test_malformed_jscpd_report_recorded_as_error_all_tools_present
        #   AssertionError: 1 != 2
        #   Ran 1 test in 0.211s
        #   FAILED (failures=1)
        with tempfile.TemporaryDirectory() as d:
            cwd = Path(d)
            (cwd / "ruff.toml").write_text(EXTEND_LINE)
            _write_base_copy(cwd)
            (cwd / "a.py").write_text("x = 1\n")
            (cwd / ".jscpd.json").write_text("{bad")

            result = _run(cwd, ["--report", "out"])

            self.assertEqual(result.returncode, 2)
            _, entries = _read_index(cwd, "out")
            self.assertEqual(list(entries.keys()), ["ruff-base", "ruff-check", "ruff-format", "jscpd"])
            self.assertEqual(entries["jscpd"]["status"], "error")
            self.assertIsNotNone(entries["jscpd"].get("message"))

    def test_autofix_exits_1_when_unfixable_finding_remains(self):
        # PLR0913 (too-many-arguments) fires on a function with 4 params; ruff cannot autofix it.
        # autofix exits 1 because the finding persists after the fix pass.
        # Positive control: test_autofix_removes_unused_import_writes_base_copy_exits_0 proves exit 0.
        #
        # Mutation 9 (_aggregate: drop `if any(s == "findings")` branch, always return 0 for non-error):
        #   FAIL: test_autofix_exits_1_when_unfixable_finding_remains
        #   AssertionError: 0 != 1
        #   Ran 1 test in 0.189s
        #   FAILED (failures=1)
        with tempfile.TemporaryDirectory() as d:
            cwd = Path(d)
            (cwd / "ruff.toml").write_text(EXTEND_LINE)
            (cwd / "a.py").write_text("def f(a, b, c, d):\n    return a + b + c + d\n")

            result = _run(cwd, [])

            self.assertEqual(result.returncode, 1)


if __name__ == "__main__":
    unittest.main()
