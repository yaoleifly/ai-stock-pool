import csv
import json
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

import apply_pool_adds
import discovery_engine as engine


def signal(sid, ticker, title, date="2026-12-29", kind="news", theme="AI PCB and advanced packaging"):
    row = {field: "" for field in engine.SIGNAL_FIELDS}
    row.update(signal_id=sid, date=date, source_type=kind, title=title, source_url=f"https://e.com/{sid}", theme=theme, tickers_mentioned=ticker, mapped_tickers=ticker)
    return engine.Signal(**row)


def candidate(ticker, rec="observe", presence="not_in_pool"):
    return {"ticker": ticker, "company": ticker + " Inc", "market": "美股", "recommendation": rec, "pool_presence": presence, "total_score": 50, "theme": "x"}


class PendingTests(unittest.TestCase):
    def setUp(self):
        self.dir = tempfile.TemporaryDirectory()
        self.addCleanup(self.dir.cleanup)
        root = Path(self.dir.name)
        for name, file in (("HISTORY_FILE", "h.csv"), ("PENDING_FILE", "p.json")):
            patcher = patch.object(engine, name, root / file)
            patcher.start()
            self.addCleanup(patcher.stop)
        pool = {"TSM": {"ticker": "TSM", "category": "半导体与设备", "sector": "半导体与设备", "chain_layer": "上游"}}
        self.context = {"pool_rows": list(pool.values()), "pool_by_ticker": pool}

    def run_day(self, day, signals, candidates):
        engine.update_discovery_history(day, self.context, {}, signals, [], candidates)
        return [item["ticker"] for item in engine.update_pending(day, self.context, signals, candidates)]

    def test_needs_three_runs_in_a_row_and_two_stories(self):
        two = [signal("1", "AMD", "A"), signal("2", "AMD", "B"), signal("3", "HPE", "C")]
        both = [candidate("AMD"), candidate("HPE")]
        self.assertEqual(self.run_day("2026-12-26", two, both), [])
        self.assertEqual(self.run_day("2026-12-29", two, both), [])
        self.assertEqual(self.run_day("2026-12-29", two, both), [])  # 同一天重跑不多算
        self.assertEqual(self.run_day("2026-12-30", two, both), ["AMD"])  # HPE 只有一条新闻
        item = json.loads(engine.PENDING_FILE.read_text(encoding="utf-8"))["items"][0]
        self.assertEqual((item["runs"], item["category"], item["chain_layer"], item["theme"], len(item["stories"])), (3, "半导体与设备", "上游", "AI PCB 与先进封装", 2))

    def test_a_gap_restarts_the_count(self):
        two = [signal("1", "AMD", "A"), signal("2", "AMD", "B")]
        for day, rows in (("2026-12-26", [candidate("AMD")]), ("2026-12-29", [candidate("AMD")]), ("2026-12-30", [candidate("NVDA", "already_in_pool", "online_pool")]), ("2026-12-31", [candidate("AMD")])):
            self.assertEqual(self.run_day(day, two, rows), [])

    def test_stays_two_weeks_then_leaves_and_leaves_once_in_pool(self):
        two = [signal("1", "AMD", "A"), signal("2", "AMD", "B")]
        for day in ("2026-12-28", "2026-12-29", "2026-12-30"):
            self.run_day(day, two, [candidate("AMD")])
        self.assertEqual(self.run_day("2027-01-13", [], [candidate("X", "reject")]), ["AMD"])
        self.assertEqual(self.run_day("2027-01-14", [], [candidate("X", "reject")]), [])
        self.run_day("2027-01-15", two, [candidate("AMD")])
        engine.PENDING_FILE.write_text(json.dumps({"items": [{"ticker": "TSM", "last_seen": "2027-01-15"}]}), encoding="utf-8")
        self.assertEqual(self.run_day("2027-01-16", [], [candidate("X", "reject")]), [])

    def test_papers_and_theme_links_do_not_count(self):
        signals = [signal("1", "AMD", "A", kind="arxiv"), signal("2", "NVDA", "B")]
        self.assertEqual(engine.named_outsiders(signals, [candidate("AMD"), candidate("NVDA", "already_in_pool", "online_pool")]), {})


class PoolAddsTests(unittest.TestCase):
    ROWS = [{"ticker": "NVDA", "chain_layer": "上游"}, {"ticker": "MSFT", "chain_layer": "下游"}]
    ADD = {"ticker": "AMD", "company": "Advanced Micro Devices", "market": "美股", "category": "半导体与设备", "sector": "半导体与设备", "chain_layer": "上游", "source": "主动发现", "added_date": "2026-12-30", "status": "持仓核心"}

    def test_adds_only_new_valid_rows(self):
        bad = [{**self.ADD, "ticker": "NVDA"}, {**self.ADD, "ticker": "amd"}, {**self.ADD, "ticker": "X", "chain_layer": "别处"}, {**self.ADD, "ticker": "Y", "company": "=cmd()"}, {**self.ADD, "ticker": "002156", "market": "A股"}, "x"]
        out = apply_pool_adds.merge(self.ROWS, [self.ADD, self.ADD, *bad])
        self.assertEqual([row["ticker"] for row in out], ["AMD"])
        self.assertEqual(out[0]["status"], "待评级")

    def test_pool_file_untouched_when_list_is_unavailable_and_appended_otherwise(self):
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / "pool.csv"
            path.write_text(apply_pool_adds.POOL_FILE.read_text(encoding="utf-8"), encoding="utf-8")
            before = path.read_text(encoding="utf-8")
            with patch.object(apply_pool_adds, "POOL_FILE", path):
                with patch.object(apply_pool_adds, "fetch_adds", side_effect=OSError("down")):
                    self.assertEqual(apply_pool_adds.main(), 0)
                self.assertEqual(path.read_text(encoding="utf-8"), before)
                with patch.object(apply_pool_adds, "fetch_adds", return_value=[{**self.ADD, "ticker": "ZZZQ"}]):
                    self.assertEqual(apply_pool_adds.main(), 0)
            text = path.read_text(encoding="utf-8")
            self.assertTrue(text.startswith(before))
            self.assertEqual(list(csv.DictReader(text.splitlines()))[-1]["ticker"], "ZZZQ")


if __name__ == "__main__":
    unittest.main()
