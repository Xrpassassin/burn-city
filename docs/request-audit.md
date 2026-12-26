# Private request audit

The BURN City production Fly app records a limited set of signals: HTTP 429s,
413s, denied admin endpoints, a few categories of rejected scanner requests,
and game WebSocket admission rejected by the existing origin/limit checks.
An event is not proof of an attack; some reflect legitimate retries. This
observer makes no new access or blocking decisions.

Records contain UTC milliseconds, a fixed route category, status/reason, a
server-generated ID and a validated `Fly-Client-IP` when present. The IP is
the peer observed by the trusted public Fly proxy, not someone's identity.
For another edge or a private ingress, treat the field as unverified until
that ingress is separately validated. Forwarded-for, the peer socket,
raw paths, query strings, bodies, cookies, wallet addresses and signatures
are not collected by this observer. Traffic Fly drops before it reaches
the app is not visible here.

- No web endpoint or client export. The SQLite file is
  `/data/private-request-audit/events.sqlite` (directory mode 0700, file 0600).
- On the Fly machine, authorized operators can open the file read-only with
  Node's built-in `node:sqlite` and query `signals ORDER BY utc_ms DESC`.
  Keep results within the operations team; don't paste raw IPs into public chat.
- Active data is purged after 24 hours (checked at least once a minute while
  running and on startup), capped at 10,000 rows, and sampled at most once
  per minute for each IP/category/status/reason, with a machine-wide cap of
  120 distinct signals per minute. Fly volume snapshots follow their own
  retention policy and may retain older copies.
- `REQUEST_AUDIT=0` disables collection. Stopping the process or opting out
  also stops scheduled purging; if disabling permanently, an authorized
  operator should remove the old audit directory and review volume backups.
- In high traffic, export the aggregate Fly metrics for the same UTC window
  and compare against deployments before drawing conclusions. Never infer
  a person from an IP or block solely because a single event was recorded.
