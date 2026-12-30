"""Review the tracker's opt-in JSON event stream locally. Python 3.10+."""
import argparse
import json
import re
import sys
from collections import defaultdict, deque
from datetime import datetime, timedelta, timezone
from pathlib import Path

EVENTS = {"login_failure", "login_success", "record_miss"}
TAG = re.compile(r"[a-zA-Z0-9_-]{1,64}")


def parse(line):
    obj = json.loads(line)
    if not isinstance(obj, dict) or set(obj) != {"time", "client", "account", "event"}:
        raise ValueError
    if not all(isinstance(value, str) for value in obj.values()):
        raise ValueError
    if obj["event"] not in EVENTS or not all(TAG.fullmatch(obj[k]) for k in ("client", "account")):
        raise ValueError
    stamp = datetime.fromisoformat(obj["time"].removesuffix("Z") + ("+00:00" if obj["time"].endswith("Z") else ""))
    if stamp.tzinfo is None:
        raise ValueError
    return stamp.astimezone(timezone.utc), obj


def review(lines, minutes=10, threshold=5):
    if not 1 <= minutes <= 1440 or not 2 <= threshold <= 10000:
        raise ValueError("Choose 1–1440 minutes and a threshold between 2 and 10000.")
    events, findings, rejected = [], [], 0
    for line in lines:
        try:
            if len(line) > 4096:
                raise ValueError
            events.append(parse(line))
        except (ValueError, TypeError, OverflowError, RecursionError):
            rejected += 1

    window = timedelta(minutes=minutes)
    buckets = defaultdict(deque)
    for now, event in sorted(events, key=lambda row: row[0]):
        account, client, kind = (event[k] for k in ("account", "client", "event"))
        group = "missing" if kind == "record_miss" else "login"
        recent = buckets[(account, client, group)]
        while recent and now - recent[0] > window:
            recent.popleft()
        if kind == "login_success":
            if len(recent) >= threshold:
                rule = "success_after_failures"
            else:
                recent.clear()
                continue
        else:
            recent.append(now)
            if len(recent) != threshold:
                continue
            rule = "repeated_missing_records" if group == "missing" else "repeated_login_failures"
        findings.append({
            "rule": rule, "client": client, "account": account, "count": len(recent),
            "first": recent[0].isoformat(), "last": now.isoformat(),
        })
        if kind == "login_success":
            recent.clear()

    return {"events": len(events), "rejected": rejected, "window_minutes": minutes,
            "threshold": threshold, "findings": findings}


def main():
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("file", help="NDJSON file, or - for standard input")
    cli.add_argument("--minutes", type=int, default=10)
    cli.add_argument("--threshold", type=int, default=5)
    cli.add_argument("--json", action="store_true")
    args = cli.parse_args()
    try:
        with (sys.stdin if args.file == "-" else Path(args.file).open(encoding="utf-8")) as data:
            report = review(data, args.minutes, args.threshold)
    except (OSError, ValueError) as error:
        cli.error(str(error))
    if args.json:
        print(json.dumps(report, indent=2))
    else:
        print(f"{report['events']} events  /  {report['rejected']} skipped  /  {len(report['findings'])} findings")
        for case in report["findings"]:
            print(f"{case['last']}  {case['rule']}  {case['account']}  {case['client']}  ×{case['count']}")
    return 2 if report["rejected"] else 0


if __name__ == "__main__":
    sys.exit(main())
