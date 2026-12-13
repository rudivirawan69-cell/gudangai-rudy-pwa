"""Offline evaluation adapter for GudangAI intent routing; standard library only."""
from __future__ import annotations
import json
import subprocess
from pathlib import Path
from typing import Any

ROOT = Path(__file__).resolve().parents[2]
SCENARIOS = Path(__file__).with_name("scenarios.json")
PROBE = ROOT / "scripts" / "harness2-gudangai-probe.mjs"

class GudangAIProbeAdapter:
    """Deterministic probe adapter; never accesses secrets, network, or live warehouse data."""
    name = "gudangai-offline"

    def __init__(self, root: Path = ROOT) -> None:
        self.root = Path(root).resolve()
        self.scenarios = json.loads(SCENARIOS.read_text(encoding="utf-8"))["scenarios"]
        self._by_id = {item["id"]: item for item in self.scenarios}

    def tasks(self, split: str = "all") -> list[str]:
        if split not in {"all", "train", "test"}:
            raise ValueError(f"unsupported split: {split}")
        return [item["id"] for item in self.scenarios]

    def domain_of(self, task_id: str) -> str:
        return self._scenario(task_id)["domain"]

    def task_prompt(self, task_id: str) -> str:
        return self._scenario(task_id)["prompt"]

    def task_files(self, task_id: str) -> Path:
        self._scenario(task_id)
        return SCENARIOS

    def execute(self, task_id: str, harness_dir: Path | None, run_id: str, *, timeout: int | None = None) -> Path:
        self._scenario(task_id)
        if harness_dir is not None:
            raise ValueError("candidate harness overlays are disabled in offline adapter v1")
        out_dir = self.root / "artifacts" / "harness2-gudangai" / run_id / task_id
        out_dir.mkdir(parents=True, exist_ok=True)
        report = out_dir / "report.json"
        completed = subprocess.run(
            ["node", str(PROBE), "--scenarios", str(SCENARIOS), "--output", str(report)],
            cwd=self.root, check=False, capture_output=True, text=True, timeout=timeout or 60,
        )
        if completed.returncode:
            raise RuntimeError(f"GudangAI probe failed: {completed.stderr[-2000:]}")
        payload = json.loads(report.read_text(encoding="utf-8"))
        result = next((item for item in payload["results"] if item["id"] == task_id), None)
        if result is None:
            raise RuntimeError(f"probe omitted scenario {task_id}")
        (out_dir / "task-result.json").write_text(json.dumps(result, indent=2) + "\n", encoding="utf-8")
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
        forbidden = {"wrangler.jsonc", "Code.gs", ".dev.vars", ".env"}
        touched = sorted(path for path in tree if Path(path).name in forbidden)
        if touched:
            raise ValueError("adapter refuses infrastructure/secret files: " + ", ".join(touched))

    def score(self, run_dir: Path, task_id: str) -> dict[str, Any] | None:
        result = json.loads((Path(run_dir) / "task-result.json").read_text(encoding="utf-8"))
        if result.get("id") != task_id:
            raise ValueError("task result identity mismatch")
        return {"passed": bool(result.get("passed")), "expected_actions": result.get("expectedActions", []), "actual_actions": result.get("actualActions", [])}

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
    print(json.dumps({"total": len(summary), "passed": sum(x["passed"] for x in summary), "results": summary}, indent=2))
