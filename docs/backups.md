# Backups

Three layers protect the data on the Fly volume `bcg_data` (mounted at `/data`).

## 1. Fly volume snapshots (always on)
Daily scheduled snapshots of `bcg_data` are enabled with **10 days** of retention (it was 5).
Fly bills snapshot storage beyond a free allowance; at the current ~1 GB/day growth, 10 days stays inside it. Raise it up to 60 days with:

```sh
fly volumes update <volume-id> -a burn-city-game --snapshot-retention 60 --scheduled-snapshots=true
fly volumes snapshots list <volume-id> -a burn-city-game
fly volumes snapshots create <volume-id> -a burn-city-game      # on demand, e.g. right before a risky change
# restore = a NEW volume from a snapshot (never overwrites the old one):
fly volumes create bcg_data_restore -a burn-city-game --snapshot-id <vs_...> -r lax
```

## 2. Atomic JSON writes
`server/store.js save()` writes a temp file, fsyncs it, renames it over the target and fsyncs the directory, keeping the previous copy as `<name>.bak`. A crash can leave a stray `.tmp`, never a half-written live file.

## 3. Litestream (optional, continuous, off by default)
`scripts/litestream-sidecar.sh` streams SQLite databases to an S3-compatible bucket second by second. It is started by `scripts/boot.sh` **only when the bucket secrets exist**; otherwise it exits immediately. No bucket is created by the repo - bring your own (Cloudflare R2, Backblaze B2, Tigris, S3...).

```sh
fly secrets set -a burn-city-game \
  LITESTREAM_BUCKET=<bucket> LITESTREAM_ACCESS_KEY_ID=<key> LITESTREAM_SECRET_ACCESS_KEY=<secret> \
  LITESTREAM_ENDPOINT=https://<account>.r2.cloudflarestorage.com   # omit for AWS S3
# optional: LITESTREAM_REGION, LITESTREAM_PATH (default burn-city),
#           LITESTREAM_DBS="shop.db payq.db" (default shop.db; names relative to /data)
```

The next boot downloads a pinned, checksum-verified Litestream binary into `/data/bin`, writes `/data/litestream.yml`, and starts `litestream replicate`. If `shop.db` is missing (new or wiped volume) it is restored from the bucket first. Log: `/data/litestream.log`.

Manual restore (stop the server first, e.g. `touch /data/gh/DISABLE` + restart, or restore to a scratch path):

```sh
/data/bin/litestream restore -config /data/litestream.yml -o /data/shop.db.restored /data/shop.db
```

Notes: `shop.db` holds cosmetic ownership and the `tx_claims` replay guard. The payout queue lives in `payq.db`; add it to `LITESTREAM_DBS` once you are happy with the setup. Databases must be in WAL mode (they are).

## Green-only deploys
The server pulls the `release` branch, not `main`. `.github/workflows/release-promote.yml` fast-forwards `release` to the newest `main` commit whose CI check runs have all finished green (Vercel is ignored because it fails on main too). `scripts/boot.sh` falls back to `main` if `release` does not exist. To pin or roll back see the header of `scripts/boot.sh` (`/data/gh/REF`, `/data/gh/DISABLE`).
