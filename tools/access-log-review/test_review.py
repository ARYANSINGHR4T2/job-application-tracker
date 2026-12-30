import json
import unittest
from pathlib import Path
from review import review


def row(minute, kind="login_failure", account="a", client="c"):
    return json.dumps(dict(time=f"2026-01-01T00:{minute:02}:00Z", event=kind, account=account, client=client))


class Tests(unittest.TestCase):
    def test_sample(self):
        result = review(Path(__file__).with_name("sample.jsonl").read_text().splitlines())
        self.assertEqual([x["rule"] for x in result["findings"]],
                         ["repeated_login_failures", "success_after_failures"])

    def test_sort_and_window(self):
        self.assertEqual(len(review([row(10), row(0)], threshold=2)["findings"]), 1)
        self.assertFalse(review([row(11), row(0)], threshold=2)["findings"])

    def test_isolation(self):
        events = [row(0), row(1, account="b"), row(2, client="d"), row(3, "record_miss")]
        self.assertFalse(review(events, threshold=2)["findings"])

    def test_success_resets_failures(self):
        events = [row(0), row(1, "login_success"), row(2)]
        self.assertFalse(review(events, threshold=2)["findings"])

    def test_repeated_misses(self):
        events = [row(i, "record_miss") for i in range(8)]
        self.assertEqual([x["rule"] for x in review(events)["findings"]], ["repeated_missing_records"])

    def test_reject_bad_data(self):
        bad = ["[]", "invalid", row(0, "unknown"), row(0).replace("Z", ""), row(0, client="a b")]
        report = review(bad + [row(0)])
        self.assertEqual((report["events"], report["rejected"]), (1, 5))
        with self.assertRaises(ValueError):
            review([], threshold=1)
