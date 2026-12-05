# Ignition Board

BURN City main HUD: **⋯ → Ecosystem → Ignition Board**. Direct URL: `/ignition/`.
There is no wallet code, admin route, signing, funds transfer, or dependency on
the RPG. The board uses Firestorm-style colors but is hosted by BURN City,
not on the separate XRPburn.com site.

## Current launch state

FUSE already launched. IGNITE is the planned FUSE-related pairing layer. The
board does not claim redeemability, verified backing, reserves, or live pools.
The checked-in public feed has `state: not_connected`, no issuer and no records.

## Public feed contract for a future worker

The board reads the same-origin `/ignition/feed.json` path as a read-only
cached snapshot. No arbitrary URL is accepted. Publish only after authenticating
completed launches from the official Bitx source (or an approved staged
intake), verifying the exact issuer, currency and successful validated XRPL
transactions, and reconciling the pool with the configured IGNITE asset. The
browser validates shape and duplicate receipts, **not** ledger consensus or
the source's authority. Do not expose unsigned/unreconciled job records as
confirmed pools. Atomically replace the snapshot or serve the same path from a
separate trusted publisher when ready. Stale snapshots older than 15 minutes
are labeled stale. No key, private wallet data, reserve amount, or credential
belongs in the feed or the static build.

Version 1: `{version:1,state:"connected",asOf,igniteAsset,launches}`, where
`asOf` is an ISO UTC timestamp, `igniteAsset` is null or `{issuer,currency}`,
and `launches` has up to 500 records. Each record has `issuer`, `currency`
(exact XRPL asset wire identity), `ticker` (short safe display label),
`launchTx` (successful launch receipt), `observedAt` (UTC), and `status`.
Allowed statuses are `waiting_funding`, `in_review`, `pool_confirmed`, and
`skipped`. Only `pool_confirmed` may include, and must include, a validated
`poolTx` different from any launch receipt; it also requires an IGNITE issuer.
The producer must normalize codes, cryptographically validate account
addresses, and never publish two records for the same issuer/currency pair.
The frontend uses fixed XRPSCAN URLs constructed from normalized hashes.

Run `node test/ignition-board.test.mjs` and `node client/js/hud-zones.test.mjs`.
