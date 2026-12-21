"""Tool invocations for one codestyle run. Arguments are assembled here and nowhere else."""

import os
import shutil
import sys
import sysconfig
import tomllib
from collections.abc import Callable
from dataclasses import dataclass
from importlib.resources import files
from pathlib import Path
from typing import Any

from ruff import find_ruff_bin

BASE_COPY = Path(".codestyle") / "ruff.base.toml"
EXTEND_VALUE = BASE_COPY.as_posix()
PACKAGE_RUFF = files("enzo_codestyle") / "ruff.toml"
LINK_HINT = f'add a ruff.toml containing: extend = "{EXTEND_VALUE}"'


@dataclass
class Blocked:
    """Pre-resolved failure state: the tool will not run."""

    status: str
    message: str


@dataclass
class RunOptions:
    """All arguments for one codestyle run."""

    check: bool
    extra: list[str]
    report_dir: Path | None
    cwd: Path


@dataclass
class Run:
    """One tool invocation, or a blocked or deferred entry that still appears in the report."""

    tool: str
    args: list[str] | None = None
    fn: Callable[[], Any] | None = None
    report: str | None = None
    stdout_report: bool = False
    count: Callable[[Any], int] | None = None
    blocked: Blocked | None = None
    requires: str | None = None


def project_ruff_extend(cwd: Path) -> str | None:
    """Return the extend value of the ruff config that governs cwd, by ruff's same-directory precedence.

    Returns None when cwd holds no ruff config.
    """
    for name in (".ruff.toml", "ruff.toml"):
        path = cwd / name
        if path.exists():
            return tomllib.loads(path.read_text(encoding="utf-8")).get("extend")
    pyproject = cwd / "pyproject.toml"
    if pyproject.exists():
        tool_ruff = tomllib.loads(pyproject.read_text(encoding="utf-8")).get("tool", {}).get("ruff")
        if tool_ruff is not None:
            return tool_ruff.get("extend")
    return None


def _count_jscpd_clones(data: dict) -> int:
    """Return the clone count from a parsed jscpd JSON report."""
    return data["statistics"]["total"]["clones"]


def _ruff_base_run(check: bool, cwd: Path) -> Run:
    """Execute the ruff-base step and return a Run whose blocked field reflects the outcome.

    Checks the extend link first; a failed link writes nothing and returns an error entry.
    In autofix, writes the base copy after a successful link check. In check mode, reports
    a stale or missing copy as a findings entry.
    """
    if project_ruff_extend(cwd) != EXTEND_VALUE:
        return Run("ruff-base", blocked=Blocked("error", LINK_HINT))
    if check:
        copy_path = cwd / BASE_COPY
        if not copy_path.exists() or copy_path.read_bytes() != PACKAGE_RUFF.read_bytes():
            return Run(
                "ruff-base",
                blocked=Blocked("findings", "run codestyle to refresh .codestyle/ruff.base.toml"),
            )
    else:
        copy_path = cwd / BASE_COPY
        copy_path.parent.mkdir(parents=True, exist_ok=True)
        copy_path.write_bytes(PACKAGE_RUFF.read_bytes())
    return Run("ruff-base")


def _ruff_check_run(options: RunOptions) -> Run:
    """Build the ruff-check run entry."""
    try:
        ruff_bin = str(find_ruff_bin())
    except OSError as exc:
        return Run("ruff-check", blocked=Blocked("error", f"cannot find ruff: {exc}"), requires="ruff-base")
    report_args = (
        ["--output-format", "json", "-o", str(options.report_dir / "ruff-check.json")] if options.report_dir else []
    )
    report = "ruff-check.json" if options.report_dir else None
    return Run(
        tool="ruff-check",
        args=[ruff_bin, "check", *(["--fix"] if not options.check else []), *report_args, *options.extra, "."],
        report=report,
        count=len if report else None,
        requires="ruff-base",
    )


def _ruff_format_run(options: RunOptions) -> Run:
    """Build the ruff-format run entry."""
    try:
        ruff_bin = str(find_ruff_bin())
    except OSError as exc:
        return Run("ruff-format", blocked=Blocked("error", f"cannot find ruff: {exc}"), requires="ruff-base")
    has_report = options.report_dir is not None and options.check
    report_args = ["--output-format", "json"] if has_report else []
    return Run(
        tool="ruff-format",
        args=[ruff_bin, "format", *(["--check"] if options.check else []), *report_args, "."],
        report="ruff-format.json" if has_report else None,
        stdout_report=has_report,
        count=len if has_report else None,
        requires="ruff-base",
    )


def _jscpd_run(options: RunOptions) -> Run:
    """Build the jscpd run entry. Returns a blocked entry when jscpd cannot be found."""
    jscpd_exe = "jscpd.exe" if sys.platform == "win32" else "jscpd"
    jscpd_bin = None
    for scripts_dir in (
        sysconfig.get_path("scripts"),
        sysconfig.get_path("scripts", f"{os.name}_user"),
    ):
        if scripts_dir:
            candidate = Path(scripts_dir) / jscpd_exe
            if candidate.is_file():
                jscpd_bin = str(candidate)
                break
    if jscpd_bin is None:
        jscpd_bin = shutil.which("jscpd")
    if jscpd_bin is None:
        message = "cannot find jscpd; reinstall enzo-codestyle, which depends on it"
        return Run("jscpd", blocked=Blocked("error", message))
    reporter_args = (
        ["--reporters", "json", "--output", str(options.report_dir / "jscpd")]
        if options.report_dir
        else ["--reporters", "console"]
    )
    return Run(
        tool="jscpd",
        args=[jscpd_bin, "--format", "python", *reporter_args, ".", "--exit-code=1"],
        report="jscpd/jscpd-report.json" if options.report_dir else None,
        count=_count_jscpd_clones if options.report_dir else None,
    )


def plan_runs(options: RunOptions) -> list[Run]:
    """Plan the tool invocations for one run, in execution order.

    Returns a list of Run entries: ruff-base, ruff-check, ruff-format, jscpd.
    The ruff-base entry is deferred via fn so its file check runs at execute time.
    """
    return [
        Run("ruff-base", fn=lambda: _ruff_base_run(options.check, options.cwd)),
        _ruff_check_run(options),
        _ruff_format_run(options),
        _jscpd_run(options),
    ]
