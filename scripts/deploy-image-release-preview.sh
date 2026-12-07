#!/usr/bin/env bash
# Only after the isolated preview app and its costs have been approved.
set -euo pipefail
APP=burn-city-image-release-preview
CONFIG=fly.image-release-preview.toml
if [[ -z "${FLY_IMAGE_RELEASE_PREVIEW_API_TOKEN:-}" ]]; then
  echo >&2 'Missing dedicated preview-only Fly token; never reuse a production token.'
  exit 2
fi
[[ -z "$(git status --porcelain)" ]] || { echo >&2 'Use a clean reviewed checkout.'; exit 2; }
SHA="$(git rev-parse HEAD)"
grep -qx "app = \"$APP\"" "$CONFIG"
grep -qx '  BURN_IMAGE_RELEASE = "1"' "$CONFIG"
grep -qx '  XRPL_NETWORK = "testnet"' "$CONFIG"
grep -qx '  DRY_RUN = "true"' "$CONFIG"
! grep -qE 'bcg_data|\[+mounts|burn-city-game' "$CONFIG" || exit 2
export FLY_API_TOKEN="$FLY_IMAGE_RELEASE_PREVIEW_API_TOKEN"
flyctl deploy --app "$APP" --config "$CONFIG" --remote-only --ha=false --build-arg "BURN_BUILD_SHA=$SHA"
unset FLY_API_TOKEN FLY_IMAGE_RELEASE_PREVIEW_API_TOKEN
node scripts/check-image-release.cjs "https://$APP.fly.dev" "$SHA"
