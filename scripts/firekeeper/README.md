# The Burned Knight — local derivative prototype

This is one **developer-only** original full-body 3D interpretation of BURN's
Firekeepers NFT The Burned Knight, token
`0008C350CBA4A5AF2A8012786865E81067D054E55EB87419AB7EBCCB05B9542F`.
The project owner authorized local derivative design, including an independently
authored lower body. Source portrait: local verified gallery thumbnail
`client/assets/pyretheum-gallery/firekeepers-9.webp`, SHA256
`122181fd0985db49d840a5c87351e759bc3cb2221af8c910d7de2e3fc87b0e6c`.
No reference image or asset was uploaded to a service. No external generation,
paid provider, mint, checkout, wallet, ownership or entitlement operations.

The geometry and texture atlas are procedural original authoring. This is not
an image projection, reconstruction of an unprovided original lower body, or
a recolored existing player body. Recognizable green plates, dark rounded
helmet, angular gold eye slits and radiant collar follow the reference; leg armor,
gauntlets, boots and back are a new local interpretation. The existing compatible
18-joint skeleton, repaired bind matrices and in-house motion clips are copied
exactly, not approximated by newly invented animation.

**Rig provenance:** [Gas Mask Guy](https://sketchfab.com/3d-models/gas-mask-guy-5db403f2df174f7f9abbe967f02ab3cd)
by [The Creator](https://sketchfab.com/the_cre4tor), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).
Burn City already credits and modified this source rig. The original Gas Mask
Guy visual mesh and texture are not reused here. Existing in-house
idle/walk/run/sprint/air/ride/sit/jump animation is carried byte-for-byte.
See `scripts/player-avatar/README.md` for the existing skin bind and gait
attribution/provenance.

## Reproduce and review

From the checkout:
- `python scripts/firekeeper/build_burned_knight.py` writes the two GLBs and
  deterministic manifest under `client/assets/nft-avatars/prototypes/`.
  Requires Python, NumPy and Pillow; no network or paid compute.
- `python scripts/firekeeper/verify_burned_knight.py` checks real GLB geometry,
  exact source skin and clip accessors, bind pose, 41 samples per clip,
  retained joint matrices, numeric bounds/deformation. Requires SciPy.
- Serve `client/` on loopback and open `/firekeeper-local-qa.html`. This
  standalone developer QA is not linked in the game or wardrobe. It shows
  the actual source portrait and local 3D model with all eight clips, near/far
  meshes, orbit and turntable. It neither authenticates players nor proves
  live ownership or selection.
- `FIREKEEPER_SHOTS=/tmp/firekeeper-qa node scripts/firekeeper/native_qa.mjs http://127.0.0.1:8391`
  runs native desktop/portrait-phone rendering and captures sample poses.

Before any playable selection: owner's artistic review, explicit asset approval
record, runtime allowlist and verified existing NFT selection fixture, native
peer visibility/ownership transfer/revoke, same skin gate and fallback, actual
hand attachments/seated vehicle and first-person/wardrobe integration, rollback,
phone performance and green CI. No change to those paths in this prototype.

## Optional collar effect

The developer preview has an **Embers** toggle. The approved near/far meshes
stay byte-identical; the effect is a separate disposable renderer helper with
collar-only emissive flicker (not the eye slits), sparse rising world-space
light pixels, and little upward flame wisps. No dynamic lights, extra texture
or required bloom. The desktop near budget is 18 point sparks + 24 wisp
triangles (90 vertices, 2 draws); portrait-phone near budget is 10 point
sparks + 12 wisp triangles (46 vertices, 2 draws); far LOD has zero effect
geometry/draws. No production code calls the helper yet.

Run deterministic CPU checks with `node --test scripts/firekeeper/ember_effect.test.mjs`.
Run `FIREKEEPER_SHOTS=/tmp/firekeeper-embers node scripts/firekeeper/native_ember_qa.mjs http://127.0.0.1:8392`
against a loopback static server. This exercises actual WebGL rendering,
actual animated-geometry collar placement and cleanup, mobile/desktop
budgets, and no-effect far LOD.

## XRPL city walking presentation (ordinary city URL)

The ordinary XRPL city URL enables the exact local model only for the
existing server-verified selection of this one NFT, not every Firekeeper,
generic wardrobe body or metadata name. The old `?firekeeper=1` URL still
works. Explicit `?firekeeper=0`, unknown flag values and other chains retain
the existing collection placeholder. The art manifest remains not
runtime-approved for the shared multi-experience adapter; this bounded city
presentation is separate and must pass its native release gates.

The city's local presentation requires the current authenticated socket welcome
and matching server-sent self NFT record as well as current picker choice.
Peers use the existing server-sent verified NFT record. The source GLBs
lazy-load, reuse inherited walking gait and independent materials/rig per
instance, fall back on failure, discard stale near/far loads, and stop
ember particles when not visible or beyond near detail. No wallet, server
ownership, financial or eligibility changes. The same NFT picker is now
available as Settings > Account > NFT character, next to Wardrobe. Opening
it while walking uses the existing exploration input lock; a vehicle must
be exited first.

Native isolated test (requires Playwright Chromium and loopback-only
environment): `FIREKEEPER_SHOTS=/tmp/firekeeper-city node scripts/firekeeper/city_verified_picker_browser.mjs`.
The fixture starts the real local server and normal authenticated sessions,
supplies synthetic account_nfts inventory via loopback only, and exercises
actual picker selection on an unflagged ordinary URL, ordinary Explore reload, owner/peer drawing,
walking/first-person hide-return and actual server-verified revoke.
`FIREKEEPER_COMPAT=rollback` checks isolated account negatives, no special
asset requests and actual holder/peer rollback on desktop and phone.
`FIREKEEPER_COMPAT=1` runs separate Settings/phone, existing taxi transition,
rapid near/far and disconnect gates; `FIREKEEPER_COMPAT=hand` runs
a separate existing no-rival practice-attack pose gate. These are explicit
native checks, not claims that every listed check has passed in this
checkout.

No new seated driver or first-person armor mesh is added. No new combat,
weapon, ability, vehicle ownership or hit rules. Existing weapon-prop
positioning and other experiences still use existing paths.
