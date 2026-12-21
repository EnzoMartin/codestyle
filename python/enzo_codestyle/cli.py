"""Command-line interface for the Python codestyle runner."""

import argparse
import json
import subprocess
import sys
from pathlib import Path

from enzo_codestyle.tools import Run, RunOptions, plan_runs

USAGE = "codestyle [--check] [--report <dir>] [-- <extra ruff check arguments>]"
_RUFF_BASE_SKIP = "skipped: the ruff config does not extend .codestyle/ruff.base.toml"


def classify(status: int | None) -> str:
    """Map one tool's exit code to the runner contract: 0 clean, 1 findings, anything else error.

    Returns 'clean', 'findings', or 'error'.
    """
    if status == 0:
        return "clean"
    return "findings" if status == 1 else "error"


def main(argv: list[str], cwd: Path) -> int:
    """Run every planned tool and return the exit code.

    Returns 0 when all tools are clean, 1 when any tool reported a finding,
    2 when any tool could not run or arguments were invalid.
    Every tool runs even when an earlier one fails.
    """
    try:
        options = _parse_options(argv, cwd)
    except SystemExit as exc:
        return int(exc.code)
    if options.report_dir:
        options.report_dir.mkdir(parents=True, exist_ok=True)
    runs = plan_runs(options)
    results: list[dict] = []
    completed: dict[str, dict] = {}
    for run in runs:
        required = completed.get(run.requires)
        if required is not None and required["status"] == "error":
            sys.stderr.write(_RUFF_BASE_SKIP + "\n")
            entry = {
                "tool": run.tool,
                "status": "error",
                "exitCode": None,
                "findings": None,
                "report": None,
                "message": _RUFF_BASE_SKIP,
            }
        else:
            entry = _execute(run, report_dir=options.report_dir, cwd=options.cwd)
        results.append(entry)
        completed[run.tool] = entry
    exit_code = _aggregate(results)
    if options.report_dir:
        _write_index(
            report_dir=options.report_dir,
            index={
                "mode": "check" if options.check else "fix",
                "exitCode": exit_code,
                "tools": results,
            },
        )
        _print_summary(results)
    return exit_code


def run() -> None:
    """Entry point for the codestyle console script."""
    sys.exit(main(sys.argv[1:], Path.cwd()))


class _Parser(argparse.ArgumentParser):
    def error(self, message: str) -> None:
        sys.stderr.write(f"{message}\nUsage: {USAGE}\n")
        raise SystemExit(2)


def _make_parser() -> _Parser:
    parser = _Parser(
        prog="codestyle",
        usage=USAGE,
        add_help=False,
        allow_abbrev=False,
    )
    parser.add_argument("--check", action="store_true")
    parser.add_argument("--report", metavar="DIR")
    return parser


def _parse_options(argv: list[str], cwd: Path) -> RunOptions:
    """Parse argv into a RunOptions; writes error and usage to stderr then exits 2 on parse error."""
    sep = argv.index("--") if "--" in argv else len(argv)
    args = _make_parser().parse_args(argv[:sep])
    extra = argv[sep + 1 :] if sep < len(argv) else []
    report_dir = (cwd / args.report).resolve() if args.report else None
    return RunOptions(check=args.check, extra=extra, report_dir=report_dir, cwd=cwd)


def _execute(run: Run, *, report_dir: Path | None, cwd: Path) -> dict:
    """Execute one Run entry and return the index entry dict."""
    if run.fn is not None:
        run = run.fn()
    if run.blocked is not None:
        sys.stderr.write(run.blocked.message + "\n")
        return {
            "tool": run.tool,
            "status": run.blocked.status,
            "exitCode": None,
            "findings": None,
            "report": None,
            "message": run.blocked.message,
        }
    if run.args is None:
        return {"tool": run.tool, "status": "clean", "exitCode": None, "findings": None, "report": None}
    try:
        if run.stdout_report and report_dir:
            proc = subprocess.run(run.args, cwd=cwd, stdout=subprocess.PIPE)
            (report_dir / run.report).write_bytes(proc.stdout)
        else:
            proc = subprocess.run(run.args, cwd=cwd)
    except OSError as exc:
        msg = f"cannot run {run.tool}: {exc}"
        sys.stderr.write(msg + "\n")
        return {
            "tool": run.tool,
            "status": "error",
            "exitCode": None,
            "findings": None,
            "report": None,
            "message": msg,
        }
    status = classify(proc.returncode)
    findings = None
    if report_dir and status != "error" and run.count is not None and run.report:
        try:
            report_data = json.loads((report_dir / run.report).read_text(encoding="utf-8"))
            findings = run.count(report_data)
        except (ValueError, KeyError, TypeError, OSError) as exc:
            msg = f"cannot read {run.tool} report: {exc}"
            sys.stderr.write(msg + "\n")
            return {
                "tool": run.tool,
                "status": "error",
                "exitCode": proc.returncode,
                "findings": None,
                "report": None,
                "message": msg,
            }
    report_val = str(report_dir / run.report) if run.report and report_dir else None
    return {
        "tool": run.tool,
        "status": status,
        "exitCode": proc.returncode,
        "findings": findings,
        "report": report_val,
    }


def _aggregate(results: list[dict]) -> int:
    """Aggregate exit codes per the runner contract: 2 on any error, 1 on any finding, else 0."""
    statuses = [r["status"] for r in results]
    if any(s == "error" for s in statuses):
        return 2
    if any(s == "findings" for s in statuses):
        return 1
    return 0


def _write_index(*, report_dir: Path, index: dict) -> None:
    """Write codestyle-report.json to report_dir."""
    (report_dir / "codestyle-report.json").write_text(json.dumps(index, indent=2), encoding="utf-8")


def _print_summary(results: list[dict]) -> None:
    """Print one summary line per tool to stdout."""
    for entry in results:
        line = f"{entry['tool']}: {entry['status']}"
        if entry["findings"] is not None:
            line += f" ({entry['findings']} findings)"
        if entry.get("report") is not None:
            line += f" -> {entry['report']}"
        print(line)
