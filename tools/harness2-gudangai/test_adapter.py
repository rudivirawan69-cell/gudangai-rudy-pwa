"""Regression tests for the offline Harness2 adapter; standard library only."""
import json
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch, Mock

from adapter import GudangAIProbeAdapter, ROOT


class AdapterContractTests(unittest.TestCase):
    def setUp(self):
        self.adapter = GudangAIProbeAdapter()

    def test_train_and_test_splits_are_disjoint_and_complete(self):
        train = set(self.adapter.tasks("train"))
        test = set(self.adapter.tasks("test"))
        all_tasks = set(self.adapter.tasks("all"))
        self.assertTrue(train)
        self.assertTrue(test)
        self.assertTrue(train.isdisjoint(test))
        self.assertEqual(train | test, all_tasks)

    def test_scenario_and_probe_paths_follow_configured_root(self):
        self.assertEqual(self.adapter.task_files("stock-analysis"), ROOT / "tools/harness2-gudangai/scenarios.json")
        self.assertEqual(self.adapter.base_harness(), ROOT / "cloudflare")

    def test_rejects_unsafe_run_ids(self):
        for run_id in ("../escape", "a/b", "..", "", "x" * 65, " space"):
            with self.subTest(run_id=run_id):
                with self.assertRaises(ValueError):
                    self.adapter.execute("stock-analysis", None, run_id)

    def test_rejects_invalid_timeout_and_unknown_task(self):
        with self.assertRaises(ValueError):
            self.adapter.execute("stock-analysis", None, "safe", timeout=0)
        with self.assertRaises(ValueError):
            self.adapter.execute("not-a-task", None, "safe")

    def test_execute_invokes_only_selected_scenario(self):
        def fake_run(command, **kwargs):
            output = Path(command[command.index("--output") + 1])
            selected = command[command.index("--scenario") + 1]
            self.assertEqual(selected, "stock-analysis")
            output.write_text(json.dumps({
                "total": 1,
                "results": [{
                    "id": selected,
                    "passed": True,
                    "expectedActions": ["getAllStock"],
                    "actualActions": ["getAllStock"],
                }],
            }), encoding="utf-8")
            return Mock(returncode=0, stderr="")

        with tempfile.TemporaryDirectory() as tmp:
            adapter = GudangAIProbeAdapter(root=ROOT)
            with patch("adapter.subprocess.run", side_effect=fake_run) as run:
                result_dir = adapter.execute("stock-analysis", None, "unit-test", timeout=10)
            self.assertEqual(run.call_count, 1)
            self.assertTrue((result_dir / "task-result.json").is_file())

    def test_rejects_infrastructure_and_environment_files(self):
        with self.assertRaises(ValueError):
            self.adapter.validate_tree({"nested/.env.production": "x"})
        with self.assertRaises(ValueError):
            self.adapter.validate_tree({"config/wrangler.jsonc": "{}"})

    def test_score_requires_boolean_and_matching_task_identity(self):
        with tempfile.TemporaryDirectory() as tmp:
            result = Path(tmp) / "task-result.json"
            result.write_text(json.dumps({"id": "stock-analysis", "passed": "false"}), encoding="utf-8")
            with self.assertRaises(ValueError):
                self.adapter.score(Path(tmp), "stock-analysis")
            result.write_text(json.dumps({"id": "po-status", "passed": True}), encoding="utf-8")
            with self.assertRaises(ValueError):
                self.adapter.score(Path(tmp), "stock-analysis")


if __name__ == "__main__":
    unittest.main()
