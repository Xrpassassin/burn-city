#!/bin/sh
# Optional Litestream replication of the SQLite databases on the /data volume to an S3-compatible bucket.
# Called by scripts/boot.sh before the game server starts. It does NOTHING unless LITESTREAM_BUCKET (and credentials)
# are set as Fly secrets, so a deploy without them behaves exactly as before. See docs/backups.md.
#
# Env:  LITESTREAM_BUCKET (required)  LITESTREAM_ACCESS_KEY_ID + LITESTREAM_SECRET_ACCESS_KEY (required, read by litestream itself)
#       LITESTREAM_ENDPOINT (optional, e.g. a Cloudflare R2 / Backblaze B2 / Tigris URL)   LITESTREAM_REGION (optional)
#       LITESTREAM_PATH (default burn-city)   LITESTREAM_DBS (default "shop.db", space separated, relative to DATA_DIR)
#       LITESTREAM_VERSION / LITESTREAM_SHA256 (pinned amd64 build; override both together)
#       LITESTREAM_RESTORE=0 to skip the restore-if-missing step
# Nothing here prints a credential.
[ -n "${LITESTREAM_BUCKET:-}" ] || exit 0
if [ -z "${LITESTREAM_ACCESS_KEY_ID:-}" ] || [ -z "${LITESTREAM_SECRET_ACCESS_KEY:-}" ]; then echo "litestream: LITESTREAM_BUCKET is set but credentials are missing - not starting"; exit 0; fi
D=${DATA_DIR:-/data}; VER=${LITESTREAM_VERSION:-v0.3.13}; SHA=${LITESTREAM_SHA256:-eb75a3de5cab03875cdae9f5f539e6aedadd66607003d9b1e7a9077948818ba0}
BIN=$(command -v litestream 2>/dev/null || true)
if [ -z "$BIN" ]; then
  BIN="$D/bin/litestream"
  if [ ! -x "$BIN" ]; then
    mkdir -p "$D/bin" && T="$D/bin/litestream.tgz" \
      && wget -q -T 60 -O "$T" "https://github.com/benbjohnson/litestream/releases/download/$VER/litestream-$VER-linux-amd64.tar.gz" \
      && [ "$(sha256sum "$T" | cut -d' ' -f1)" = "$SHA" ] && tar xzf "$T" -C "$D/bin" litestream && chmod +x "$BIN" || { rm -f "$T" "$BIN"; echo "litestream: download/checksum failed - replication not started"; exit 0; }
    rm -f "$T"
  fi
fi
CFG="$D/litestream.yml"; DBS=${LITESTREAM_DBS:-shop.db}; P=${LITESTREAM_PATH:-burn-city}
{ echo "dbs:"
  for db in $DBS; do
    echo "  - path: $D/$db"
    echo "    replicas:"
    echo "      - type: s3"
    echo "        bucket: \${LITESTREAM_BUCKET}"
    echo "        path: $P/$db"
    [ -n "${LITESTREAM_ENDPOINT:-}" ] && echo "        endpoint: \${LITESTREAM_ENDPOINT}"
    [ -n "${LITESTREAM_REGION:-}" ] && echo "        region: \${LITESTREAM_REGION}"
    echo "        retention: 168h"
    echo "        snapshot-interval: 6h"
  done; } > "$CFG"
# a replaced/empty volume: pull the database back before the server creates a fresh one (no-op when the db exists)
if [ "${LITESTREAM_RESTORE:-1}" != "0" ]; then
  for db in $DBS; do "$BIN" restore -config "$CFG" -if-db-not-exists -if-replica-exists "$D/$db" || echo "litestream: restore of $db failed (continuing)"; done
fi
if pidof litestream >/dev/null 2>&1; then echo "litestream: already running"; exit 0; fi
nohup "$BIN" replicate -config "$CFG" >> "$D/litestream.log" 2>&1 &
echo "litestream: replicating $DBS"
