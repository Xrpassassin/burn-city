#!/bin/sh
# Fly machine start command:  sh /data/boot.sh   (a copy of this file on the volume)
# Self-deploying supervisor:
#  - pulls the GitHub ref in /data/gh/REF (default: the 'release' branch, else heads/main), syntax-checks it, runs it from /data/gh/cur
#  - every POLL seconds checks GitHub release (green main); when it changes, restarts onto the new commit (live in ~3 min)
#  - bad download/checks -> keeps last good copy; crash within 30s -> next run uses previous copy
#  - fallbacks: /data/gh/cur -> /data/patch/app (legacy, if present) -> image /app
# Pin/rollback: echo tags/<tag> > /data/gh/REF (polling pauses while pinned).  Kill switch: touch /data/gh/DISABLE
G=/data/gh; mkdir -p "$G"; POLL=${POLL:-180}
REPO=Xrpassassin/burn-city
PID=
trap 'echo "boot: stopping"; [ -n "$PID" ] && kill -TERM $PID 2>/dev/null && wait $PID; exit 0' TERM INT

# Stream with wget (busybox) so the ~50MB main tarball is never buffered in Node RAM.
# The previous Node fetch()+arrayBuffer()+Buffer.from() copy OOMed this 256MB machine.
# Optional read-only GitHub token (Fly secret GITHUB_READ_TOKEN), needed once the repo is private.
# When set, every GitHub request carries "Authorization: Bearer <token>"; when unset, requests are
# anonymous exactly as before. BusyBox wget (Alpine) only takes headers via --header, so when a token
# is set the wget call runs in a short-lived forked subshell: the token is not in the long-lived boot
# process's argument list, and it is never echoed or written to disk.
#
# Tarball: with a token, use the API tarball endpoint, which redirects to a short-lived signed
# codeload URL (direct codeload URLs do not accept fine-grained tokens for private repos). Without a
# token, the direct codeload URL is used exactly as before.
fetch() {
  if [ "$2" = "-" ]; then
    if [ -n "${GITHUB_READ_TOKEN:-}" ]; then
      ( exec wget -q -T 30 -O - -U burn-city-boot --header 'Accept: application/vnd.github.sha' --header "Authorization: Bearer $GITHUB_READ_TOKEN" "$1" )
    else
      wget -q -T 30 -O - -U burn-city-boot --header 'Accept: application/vnd.github.sha' "$1"
    fi
  else
    if [ -n "${GITHUB_READ_TOKEN:-}" ]; then
      case "$1" in
        https://codeload.github.com/"$REPO"/tar.gz/*) set -- "https://api.github.com/repos/$REPO/tarball/${1##*/}" "$2" ;;
      esac
      ( exec wget -q -T 120 -O "$2" -U burn-city-boot --header "Authorization: Bearer $GITHUB_READ_TOKEN" "$1" )
    else
      wget -q -T 120 -O "$2" -U burn-city-boot "$1"
    fi
  fi
}

pull() {
  REF=$(cat "$G/REF" 2>/dev/null)
  if [ -n "$REF" ]; then
    SHA=$(fetch "https://api.github.com/repos/$REPO/commits/${REF#*/}" - 2>/dev/null)
  else
    # Green-only deploys: follow the 'release' branch (fast-forwarded to main only after CI is green, see
    # .github/workflows/release-promote.yml). If it does not exist yet, fall back to main exactly as before.
    REF=heads/release
    SHA=$(fetch "https://api.github.com/repos/$REPO/commits/release" - 2>/dev/null)
    [ ${#SHA} -eq 40 ] || { REF=heads/main; SHA=$(fetch "https://api.github.com/repos/$REPO/commits/main" - 2>/dev/null); }
  fi
  [ ${#SHA} -eq 40 ] || { echo "boot: GitHub unreachable, keeping last good copy"; return; }
  fetch "https://codeload.github.com/$REPO/tar.gz/$SHA" "$G/m.tgz" || { echo "boot: download failed, keeping last good copy"; return; }
  rm -rf "$G/new" && mkdir "$G/new" && tar xzf "$G/m.tgz" -C "$G/new" --strip-components=1 \
    && node --check "$G/new/server/server.js" && node --check "$G/new/server/game.js" \
    && { rm -rf "$G/prev"; [ -d "$G/cur" ] && mv "$G/cur" "$G/prev"; mv "$G/new" "$G/cur"; echo "$SHA" > "$G/SHA"; echo "boot: deployed $REF $SHA"; } \
    || echo "boot: new code failed checks, keeping last good copy"
}

USEPREV=
while true; do
  DIR=/app
  if [ -f /data/patch/app/server/server.js ] && [ ! -f /data/patch/DISABLE ]; then DIR=/data/patch/app; fi
  if [ ! -f "$G/DISABLE" ]; then
    [ -z "$USEPREV" ] && pull
    if [ -n "$USEPREV" ] && [ -f "$G/prev/server/server.js" ]; then DIR="$G/prev"; elif [ -f "$G/cur/server/server.js" ]; then DIR="$G/cur"; fi
  fi
  USEPREV=
  cd "$DIR"; [ "$DIR" != /app ] && ln -sfn /app/node_modules node_modules
  [ -f "$DIR/scripts/litestream-sidecar.sh" ] && { sh "$DIR/scripts/litestream-sidecar.sh" || true; }   # optional SQLite replication; a no-op unless LITESTREAM_BUCKET is set
  echo "boot: starting from $DIR"
  START=$(date +%s)
  node --disable-warning=ExperimentalWarning server/server.js & PID=$!
  while kill -0 $PID 2>/dev/null; do
    sleep "$POLL" & wait $!
    [ -f "$G/DISABLE" ] || [ -f "$G/REF" ] && continue
    NEW=$(fetch "https://api.github.com/repos/$REPO/commits/main" - 2>/dev/null)
    if [ ${#NEW} -eq 40 ] && [ "$NEW" != "$(cat "$G/SHA" 2>/dev/null)" ]; then
      echo "boot: main moved to $NEW, redeploying"; kill -TERM $PID; wait $PID; break
    fi
  done
  wait $PID 2>/dev/null
  if [ $(( $(date +%s) - START )) -lt 30 ]; then echo "boot: crashed fast, trying previous copy"; USEPREV=1; sleep 3; fi
  PID=
done
