# Access Log Review

A small defensive tool for reviewing the tracker's sign-in and missing-record events offline. It takes a batch of newline-delimited JSON, orders the valid events by UTC time and uses a sliding window for each account and client pair. Requires Python 3.10+ with no extra packages.

## Try it

From this directory run

```sh
python3 review.py sample.jsonl
python3 review.py sample.jsonl --json --minutes 10 --threshold 5
python3 -m unittest
```

The synthetic sample gives two findings. Five failed logins occur in ten minutes, then the same account and client sign in successfully. The sixth event might simply be the owner remembering a password. The report helps prioritize manual review. It never blocks a user.

| Finding | What to review |
| --- | --- |
| `repeated_login_failures` | Failed sign-ins reaching the threshold for a client and account |
| `success_after_failures` | Success after at least that many failures in the window |
| `repeated_missing_records` | Updates or deletions that repeatedly found no matching record, including stale dashboards |

Success clears the current failure window. The time boundary is inclusive. Invalid lines are counted and skipped. A partial report exits with status 2. Only use modest batches that fit in memory.

## Review a local session

From the **repository root** run `TRACKER_AUDIT=1 node server/server.js > audit.ndjson` in a private directory with restricted file permissions. Stop the server before reading the file with `python3 tools/access-log-review/review.py audit.ndjson`. Delete the file once you are done. The normal startup command leaves this audit stream off.

The tracker emits just `time`, `event`, `client` and `account`. The last two are pseudonyms derived with a new random key at each server start. They are linkable within that run. Local clients can share the same loopback address. Use separate files for different runs. Keep logs and generated reports private.
