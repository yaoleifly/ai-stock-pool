import csv
import json
import os
import tempfile
import unittest
from datetime import datetime, timezone
from pathlib import Path
from unittest.mock import patch

import discovery_engine


class DiscoveryEngineDateTests(unittest.TestCase):
    def test_report_date_uses_asia_shanghai_day_boundary(self):
        utc_time = datetime(2026, 8, 6, 16, 30, tzinfo=timezone.utc)
        with patch.object(discovery_engine, "now_utc", return_value=utc_time):
            with patch.dict(os.environ, {}, clear=False):
                os.environ.pop("DISCOVERY_TIMEZONE", None)
                self.assertEqual(discovery_engine.report_today(), "2026-08-07")

    def test_empty_refresh_is_rejected_by_safety_gate(self):
        self.assertFalse(discovery_engine.discovery_result_is_valid([], []))
        self.assertFalse(discovery_engine.discovery_result_is_valid([object()], []))
        self.assertTrue(discovery_engine.discovery_result_is_valid([object()], [{"ticker": "NVDA"}]))

    def test_latest_discovery_date_prefers_candidate_run_date(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            candidates = root / "discovery-candidates.csv"
            signals = root / "discovery-signals.csv"
            papers = root / "arxiv-papers.csv"
            with candidates.open("w", encoding="utf-8", newline="") as handle:
                writer = csv.DictWriter(handle, fieldnames=["run_date", "ticker"])
                writer.writeheader()
                writer.writerow({"run_date": "2026-09-04", "ticker": "NVDA"})
            signals.write_text("date,signal_id\n2026-09-15,new\n", encoding="utf-8")
            papers.write_text("published,arxiv_id\n2026-09-14,2609.1\n", encoding="utf-8")
            with (
                patch.object(discovery_engine, "CANDIDATES_FILE", candidates),
                patch.object(discovery_engine, "SIGNALS_FILE", signals),
                patch.object(discovery_engine, "PAPERS_FILE", papers),
            ):
                self.assertEqual(discovery_engine.latest_discovery_date(), "2026-09-04")

    def test_failure_status_records_attempt_without_advancing_data_date(self):
        with tempfile.TemporaryDirectory() as directory:
            status_path = Path(directory) / "discovery-status.json"
            with patch.object(discovery_engine, "STATUS_FILE", status_path):
                discovery_engine.write_discovery_status(
                    status="failed",
                    attempted_at="2026-09-16T09:00:00+00:00",
                    attempted_date="2026-09-16",
                    data_date="2026-09-04",
                    signals=0,
                    papers=0,
                    candidates=0,
                    warnings=["network unavailable"],
                    message="kept previous data",
                )
            payload = json.loads(status_path.read_text(encoding="utf-8"))
            self.assertEqual(payload["status"], "failed")
            self.assertEqual(payload["attemptedDate"], "2026-09-16")
            self.assertEqual(payload["dataDate"], "2026-09-04")


def tencent_line(symbol, price="10.5", stamp="20261225150000"):
    fields = [""] * 40
    fields[3], fields[4], fields[6] = price, "10", "123"
    fields[30], fields[31], fields[32], fields[33], fields[34] = stamp, "0.5", "5", "11", "9.8"
    return f'v_{symbol}="{"~".join(fields)}";'


class QuoteTests(unittest.TestCase):
    POOL = [{"ticker": "NVDA"}, {"ticker": "300308.SZ"}, {"ticker": "920808.BJ"}]

    def test_tencent_symbols_and_fields(self):
        self.assertEqual(discovery_engine.tencent_symbol("688041.SS"), "sh688041")
        self.assertEqual(discovery_engine.tencent_symbol("920808.BJ"), "bj920808")
        self.assertEqual(discovery_engine.tencent_symbol("BRK.B"), "usBRK/B")
        self.assertIsNone(discovery_engine.tencent_symbol("bad ticker"))
        text = tencent_line("sz300308") + "\n" + tencent_line("usNVDA", "140", "2026-12-24 16:00:03")
        quotes = discovery_engine.parse_tencent_quotes(text, ["NVDA", "300308.SZ"])
        self.assertEqual(quotes["300308.SZ"]["volume"], 12300)
        self.assertEqual(quotes["300308.SZ"]["timestamp"], "2026-12-25T07:00:00+00:00")
        self.assertEqual(quotes["NVDA"]["timestamp"], "2026-12-24T21:00:03+00:00")
        self.assertEqual(quotes["NVDA"]["currency"], "USD")

    def test_zero_price_and_bad_time_are_dropped(self):
        text = tencent_line("usNVDA", "0") + tencent_line("sz300308", "5", "bad")
        self.assertEqual(discovery_engine.parse_tencent_quotes(text, ["NVDA", "300308.SZ"]), {})

    def test_pool_quotes_fall_back_to_yahoo_and_report_what_is_missing(self):
        def yahoo(symbol):
            if symbol == "920808.BJ":
                raise RuntimeError("404")
            return {"price": 1.0, "changePercent": 0.0}

        with (
            patch.object(discovery_engine, "fetch_text", return_value=tencent_line("sz300308")),
            patch.object(discovery_engine, "curl_requests", object()),
            patch.object(discovery_engine, "yahoo_chart_quote", side_effect=yahoo),
        ):
            payload, warnings = discovery_engine.fetch_quotes(self.POOL)
        self.assertEqual((payload["requested"], payload["received"]), (3, 2))
        self.assertEqual(payload["missing"], ["920808.BJ"])
        self.assertEqual(payload["quotes"]["300308.SZ"]["source"], "tencent")
        self.assertEqual(payload["quotes"]["NVDA"]["source"], "yahoo")
        self.assertTrue(any("1/3" in warning for warning in warnings))

    def test_yahoo_outage_stops_early(self):
        tickers = [f"T{index}" for index in range(50)]
        with patch.object(discovery_engine, "yahoo_chart_quote", side_effect=RuntimeError("down")) as mock:
            quotes, _warnings = discovery_engine.fetch_yahoo_quotes(tickers, "x")
        self.assertEqual(quotes, {})
        self.assertEqual(mock.call_count, discovery_engine.MAX_CONSECUTIVE_QUOTE_FAILURES)


class MappingAndScoreTests(unittest.TestCase):
    def setUp(self):
        self.context = discovery_engine.build_pool_context()
        self.aliases = discovery_engine.load_aliases()

    def signal(self, title, source_type="news", date="2026-12-25"):
        entry = {"title": title, "summary": "", "url": title, "date": date, "source_type": source_type,
                 "source_name": "x", "theme_hint": "HBM memory and context storage"}
        return discovery_engine.make_signal(entry, self.aliases, self.context, "now")

    def mentions(self, text):
        return discovery_engine.direct_ticker_mentions(
            text, self.context["pool_by_ticker"], self.context["company_to_ticker"])

    def test_a_share_rows_come_from_the_merged_pool(self):
        rows = {row["ticker"]: row for row in self.context["a_rows"]}
        self.assertGreater(len(rows), 60)
        self.assertEqual(rows["000938.SZ"]["source_us"], "DELL; CIEN; MSFT; AMZN; GOOG")
        self.assertEqual(discovery_engine.source_us_tickers("NVDA rack; AI server MLCC"), "NVDA")

    def test_common_words_are_not_tickers(self):
        self.assertEqual(self.mentions("AI capex to be cut, says path to coherent LITE growth in li-ion"), set())
        self.assertIn("BE", self.mentions("Bloom Energy (BE) signs a deal"))
        self.assertEqual(self.mentions("Micron beats SanDisk"), {"MU", "SNDK"})

    def test_a_shares_need_a_named_counterpart(self):
        self.assertEqual(self.signal("HBM demand keeps rising").mapped_a_shares, "")
        self.assertIn("301308.SZ", self.signal("Micron HBM demand keeps rising").mapped_a_shares)

    def test_theme_only_support_adds_no_points_and_direct_support_ranks_higher(self):
        signals = [self.signal(f"HBM demand story {index}") for index in range(20)]
        signals += [self.signal("Micron HBM output rises"), self.signal("Micron HBM orders", date="2026-12-24")]
        rows = {row["ticker"]: row for row in discovery_engine.build_candidates(signals, [], {"quotes": {}}, self.context, "2026-12-26")}
        self.assertEqual(rows["NVDA"]["source_strength_score"], 0)
        self.assertEqual(rows["NVDA"]["sentiment_score"], 0)
        self.assertGreater(rows["MU"]["total_score"], rows["301308.SZ"]["total_score"])
        self.assertGreater(rows["301308.SZ"]["total_score"], rows["NVDA"]["total_score"])
        self.assertTrue(rows["MU"]["why_now"].startswith("Micron"))

    def test_the_same_story_found_twice_counts_once(self):
        one = self.signal("Micron HBM output rises")
        two = self.signal("Micron HBM output rises")
        two.signal_id = "other"
        self.assertEqual(len(discovery_engine.direct_support("MU", [one, two])), 1)

    def test_outside_names_need_three_direct_stories_to_be_proposed(self):
        direct = [self.signal(f"Micron HBM {index}") for index in range(3)]
        self.assertEqual(discovery_engine.recommendation(70, "not_in_pool", direct), "propose_add")
        self.assertEqual(discovery_engine.recommendation(70, "not_in_pool", direct[:1]), "observe")
        self.assertEqual(discovery_engine.recommendation(90, "not_in_pool", []), "reject")


if __name__ == "__main__":
    unittest.main()
