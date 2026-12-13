"""Offline evaluation adapter for GudangAI intent routing; standard library only."""
from __future__ import annotations

import json
import re
import subprocess
from pathlib import Path
from typing import Any

ROOT = Path(__file__).resolve().parents[2]
RUN_ID_PATTERN = re.compile(r"^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$")
VALID_SPLITS = {"all", "train", "test"}


class GudangAIProbeAdapter:
    """Deterministic probe adapter; never accesses secrets, network, or live warehouse data."""

    name = "gudangai-offline"

    def __init__(self, root: Path = ROOT) -> None:
        self.root = Path(root).resolve()
        self.scenarios_path = self.root / "tools" / "harness2-gudangai" / "scenarios.json"
        self.probe_path = self.root / "scripts" / "harness2-gudangai-probe.mjs"
        document = json.loads(self.scenarios_path.read_text(encoding="utf-8"))
        self.scenarios = document["scenarios"]
        self._by_id = {item["id"]: item for item in self.scenarios}
        if any(not isinstance(item.get("id"), str) or not RUN_ID_PATTERN.fullmatch(item["id"]) for item in self.scenarios):
            raise ValueError("scenario ids must be safe path identifiers")
        if len(self._by_id) != len(self.scenarios):
            raise ValueError("scenario ids must be unique")
        if any(item.get("split") not in {"train", "test"} for item in self.scenarios):
            raise ValueError("every scenario must declare split='train' or split='test'")

    def tasks(self, split: str = "all") -> list[str]:
        if split not in VALID_SPLITS:
            raise ValueError(f"unsupported split: {split}")
        return [
            item["id"] for item in self.scenarios
            if split == "all" or item["split"] == split
        ]

    def domain_of(self, task_id: str) -> str:
        return self._scenario(task_id)["domain"]

    def task_prompt(self, task_id: str) -> str:
        return self._scenario(task_id)["prompt"]

    def task_files(self, task_id: str) -> Path:
        self._scenario(task_id)
        return self.scenarios_path

    def execute(
        self,
        task_id: str,
        harness_dir: Path | None,
        run_id: str,
        *,
        timeout: int | None = None,
    ) -> Path:
        self._scenario(task_id)
        if harness_dir is not None:
            raise ValueError("candidate harness overlays are disabled in offline adapter v1")
        if not isinstance(run_id, str) or not RUN_ID_PATTERN.fullmatch(run_id) or run_id in {".", ".."}:
            raise ValueError("run_id must be a 1-64 character safe identifier")
        if timeout is not None and (not isinstance(timeout, int) or isinstance(timeout, bool) or not 1 <= timeout <= 300):
            raise ValueError("timeout must be an integer between 1 and 300 seconds")

        artifacts_root = (self.root / "artifacts" / "harness2-gudangai").resolve()
        out_dir = (artifacts_root / run_id / task_id).resolve()
        if not out_dir.is_relative_to(artifacts_root):
            raise ValueError("artifact path escapes the adapter artifact directory")
        out_dir.mkdir(parents=True, exist_ok=True)
        report = out_dir / "report.json"
        command = [
            "node", str(self.probe_path),
            "--scenarios", str(self.scenarios_path),
            "--scenario", task_id,
            "--output", str(report),
        ]
        completed = subprocess.run(
            command,
            cwd=self.root,
            check=False,
            capture_output=True,
            text=True,
            timeout=timeout if timeout is not None else 60,
        )
        if completed.returncode:
            raise RuntimeError(f"GudangAI probe failed: {completed.stderr[-2000:]}")
        payload = json.loads(report.read_text(encoding="utf-8"))
        if payload.get("total") != 1 or len(payload.get("results", [])) != 1:
            raise RuntimeError("single-task probe must return exactly one scenario")
        result = payload["results"][0]
        if result.get("id") != task_id:
            raise RuntimeError(f"probe returned unexpected scenario: {result.get('id')!r}")
        (out_dir / "task-result.json").write_text(
            json.dumps(result, indent=2) + "\n", encoding="utf-8"
        )
        return out_dir

    def delivered(self, run_dir: Path) -> bool:
        return (Path(run_dir) / "task-result.json").is_file()

    def trajectory(self, run_dir: Path, *, obs_trunc: int = 50_000) -> str:
        result = json.loads((Path(run_dir) / "task-result.json").read_text(encoding="utf-8"))
        return "[ACTION] detectLiveActions(prompt)\n[OBSERVATION] " + json.dumps(result)[:obs_trunc]

    def deliverable_files(self, run_dir: Path) -> dict[str, str]:
        path = Path(run_dir) / "task-result.json"
        return {path.name: path.read_text(encoding="utf-8")} if path.is_file() else {}

    def deliverable_text(self, run_dir: Path) -> str:
        return self.trajectory(run_dir)

    def base_harness(self) -> Path:
        return self.root / "cloudflare"

    def validate_tree(self, tree: dict[str, str]) -> None:
        forbidden_names = {"wrangler.jsonc", "Code.gs", ".dev.vars", ".env"}
        touched = sorted(
            path for path in tree
            if Path(path).name in forbidden_names
            or Path(path).name.startswith(".env.")
        )
        if touched:
            raise ValueError("adapter refuses infrastructure/secret files: " + ", ".join(touched))

    def score(self, run_dir: Path, task_id: str) -> dict[str, Any] | None:
        result = json.loads((Path(run_dir) / "task-result.json").read_text(encoding="utf-8"))
        if result.get("id") != task_id:
            raise ValueError("task result identity mismatch")
        passed = result.get("passed")
        if not isinstance(passed, bool):
            raise ValueError("task result passed field must be a boolean")
        return {
            "passed": passed,
            "expected_actions": result.get("expectedActions", []),
            "actual_actions": result.get("actualActions", []),
        }

    def _scenario(self, task_id: str) -> dict[str, Any]:
        try:
            return self._by_id[task_id]
        except KeyError as exc:
            raise ValueError(f"unknown GudangAI scenario: {task_id}") from exc


if __name__ == "__main__":
    adapter = GudangAIProbeAdapter()
    summary = []
    for task in adapter.tasks():
        run = adapter.execute(task, None, "local")
        summary.append({"task": task, **(adapter.score(run, task) or {})})
    print(json.dumps({
        "total": len(summary),
        "passed": sum(item["passed"] for item in summary),
        "failed": sum(not item["passed"] for item in summary),
        "results": summary,
    }, indent=2))
