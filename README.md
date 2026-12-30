# Job Application Tracker

A personal dashboard for tracking job applications from the first submission to an offer. Create an account, add roles, filter by status and see how many applications are still open.

**Node.js · Express · SQLite or MongoDB · Vanilla JavaScript**

[API tests](server/test/api.test.js) · [Dashboard](client) · [Access Log Review](tools/access-log-review) · [Download source](https://github.com/ARYANSINGHR4T2/job-application-tracker/archive/refs/heads/main.zip)

## Run locally

Use Node.js 24 with npm. From the project root, run

```sh
npm run setup
npm start
```

Open [127.0.0.1 on port 5000](http://127.0.0.1:5000). Select **Create an account**, choose a username and a password of at least 12 characters. Add two roles and mark one as **Offer** to see a 50% offer rate. The dashboard counts Applied and Interview as open. Metrics reflect all roles including those hidden by the filter.

SQLite stores accounts and applications in `server/tracker.sqlite` by default. To use MongoDB instead, set `MONGO_URI` in `server/.env` before starting the server. The two databases are independent. Switching backends does not move records. Pre-account MongoDB records remain untouched and hidden until a database administrator verifies and assigns their owner.

## How it works

- The same Express process serves the client and JSON API on loopback. The server checks the host, rejects cross-origin mutations and accepts JSON bodies up to 8 KiB.
- Passwords use scrypt with random salts. An HTTP-only, SameSite Strict cookie carries an opaque session token. The server stores a digest of the token in memory. Sessions expire after eight hours or on restart.
- Every application query includes the authenticated owner. Clients cannot set that field. A missing record and one owned by another account return the same 404.
- The optional [Python audit tool](tools/access-log-review) reviews pseudonymous login and missing-record events. Try it with the synthetic sample below.

| Route | Purpose |
| --- | --- |
| POST `/api/register` or `/api/login` | Send `username` and `password` |
| GET `/api/session` | Read the signed-in username |
| POST `/api/logout` | End a session with an empty JSON object |
| GET or POST `/api/applications` | List applications or add `company` and `role` with optional `status` and `appliedDate` (YYYY-MM-DD) |
| GET `/api/applications/summary` | Totals, open roles, status counts and offer rate |
| PUT or DELETE `/api/applications/:id` | Change `status` or remove the record with an empty JSON object |

## Checks

```sh
npm test
python3 -m unittest discover -s tools/access-log-review
python3 tools/access-log-review/review.py tools/access-log-review/sample.jsonl
```

The API suite uses an in-memory SQLite database and a real HTTP server. CI repeats it with a disposable MongoDB service. Tests cover session expiry, duplicate accounts, owner isolation, input validation, rate limiting and audit output.

## Scope

Designed for local use. The rate limiter and sessions are process-local. Account recovery, email verification, a shared session store and a public HTTPS deployment are outside this version. Keep the database, environment file and optional logs private.
