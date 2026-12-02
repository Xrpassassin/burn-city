# Ithren and Dawnmere Vale

The open-world layer of the Undercroft RPG. This is our own land and lore, inspired by the *feeling* of climbing out of a first dungeon into a living countryside — not a copy of any other game, and it uses no Bethesda, Artix, or other third-party IP.

The playable slice in the ruin of Vael Ithren is unchanged as a dungeon; see [UNDERCROFT_RPG.md](./UNDERCROFT_RPG.md). This document covers the surface world you walk into after the tutorial, how it streams, how big it can be, and how multiplayer sits on the existing Fly server.

Progress is **saved on this device only** (`localStorage['bcUndercroftRPG']`). There is no XRP, payments, ranked ladder, or real-money rewards economy in Ithren.

## The land

**Ithren** is the surface realm of the pale builders who raised Vael Ithren and the Ember Crossroads. Their lumen-craft has faded. Roads, waystones, and hall-ruins still mark the vales, and the folk who stayed behind keep inns, shrines, and watchfires in the old places.

The first region is **Dawnmere Vale**, a 2 × 2 km basin of meadow, pine, a lake called **Mirrorwater**, and a packed-earth road. The climb out of the ruin opens on a south hillside at the **Mouth of Vael Ithren** — a daylight reveal after the dark of the halls. From there the road runs north to a wayside shrine, the village of **Ashwick** (inn: **The Pale Hart**), and a **Dawnmere Waystone**. East of the road, **Hollow Ford Camp** has been taken by reavers.

### Regions (planned)

| Region | Role | When |
|---|---|---|
| Dawnmere Vale | Tutorial exit, first countryside, village, shrine, camp, waystone | Phase 1 (this doc) |
| Emberfall Downs | Rolling gold grass, barrows, a second dungeon mouth | Phase 2 content |
| The Saltwind Coast | Shore, cliffs, a harbour town | later |
| Highmere | Highland pines and a mountain waystone | later |
| The Ashen Marches | Border wilds, harder camps | later |

Regions are laid out on one continuous seeded heightmap, not separate "zone" cubes. A later 8 × 8 km Ithren is the same system with more authored points of interest (POIs), not a different engine.

## Chunk streaming

The world is a regular grid of square chunks.

- **Chunk size:** 128 m. Chosen so a phone can hold a ring of neighbours, a village still fits in a chunk or two, and seams are infrequent.
- **Phase 1 extent:** 16 × 16 chunks = 2048 × 2048 m (2.048 km). Origin at the centre. World coordinates run roughly −1024…1024 m. −Z is north, matching the ruin.
- **Seed:** `0x1A7E11`. Height, biomes, roads, rivers, vegetation, and wandering spawns are deterministic functions of the seed plus chunk coordinates. Handcrafted POIs are stamped on top (flattened pads, unique meshes, discovery radii).
- **Generation:** a module worker (`chunk-worker.js`) builds height samples, biome ids, and prop lists off the main thread when `Worker` is available; otherwise the same functions run synchronously. No network fetch is required to walk the vale — the generator is the map.
- **Load radius (Chebyshev, by graphics tier):**
  - low: 2 → 5 × 5 = 25 chunks resident (~320 m to the far edge)
  - medium: 3 → 7 × 7 = 49 chunks (~448 m)
  - high: 4 → 9 × 9 = 81 chunks (~576 m)
- **LOD:** the outer ring of the load radius uses a coarser heightmesh (half the inner tessellation). Beyond the radius, fog and a sky-line do the work; distant impostor hills can be added later without changing the grid. Trees and grass are instanced and thinned by tier (low drops most grass and roughly halves trees).
- **Unload:** when a chunk leaves the radius, its unique geometries, instanced meshes, and textures (if any) are disposed and removed from the scene so GPU memory does not grow with distance walked.
- **Collision:** a walkable test on the heightfield (world edge berm, deep water, and steep slopes are blocked). The dungeon tile grid is not used in the vale.

## How big can the map be?

Streaming means **the whole map is never in memory**. Resident cost is a function of load radius, tessellation, and vegetation density — not of the total kilometres. Total size is mostly a **content and storage** question: how many unique POIs, meshes, and hand-placed events we are willing to author and ship.

### Recommended sizes

- **Phase 1 ship:** one **2 × 2 km** region (Dawnmere Vale). 256 chunks, almost entirely procedural, so the download is a few kilobytes of generator plus the existing folk / arsenal / dungeon assets already on the client. Plenty of room for a village, a lake, a road, and a handful of sites without feeling empty if vegetation and the road give the eye something to follow.
- **Next growth:** **8 × 8 km** (64 × 64 = 4096 chunks) once more authored POIs and a second region exist. Still procedural at the land level; phones keep the same 25–81 chunk window. Desktop can raise the load radius (6–8) and tessellation because it is not the memory bottleneck.
- **Practical ceiling:** a contiguous **16 × 16 km** land is still fine for storage if it stays mostly generated. Past that, hitching (worker time + GPU upload as the player sprints) and *content density* matter more than RAM. A bare procedural waste that large is cheap and dull; a dense authored city that large is a different project.

### Budgets (measured)

Measured in this repo with the iPhone 13 Playwright profile (SwiftShader is a conservative software renderer, not the phone's GPU — treat frame times as a lower bound on "is this too heavy," not a promise of device FPS). Low tier must stay playable (~30 FPS class). Numbers below were filled after the Phase 1 capture pass:

- **Measured (this landing):** iPhone 13 Playwright profile, SwiftShader (software GL — a conservative lower bound, not the phone's GPU). Low tier at the mouth / first vista: about **20 FPS**, **~130k triangles**, **25 resident chunks**, **~36 MB** JS heap, **~90–130 geometries**. The real iPhone 13 GPU should have more headroom; low remains the playable phone preset (no bloom, no shadows, pixel ratio 1, 5×5 chunks). Medium and high add bloom and a wider ring; their SwiftShader scores are not used as a ship gate.

Reasoning in brief: 25 low-tier chunks at 17×17 verts is on the order of a few hundred thousand triangles for terrain, plus a few thousand instanced trees. That is comfortable on an iPhone 13 if grass is sparse, shadows are off, and pixel ratio is 1. The 4 GB phone will not hold an 8 km unique mesh, but it does not have to.

## Multiplayer (after the tutorial)

The ruin stays single-player. Once a player walks into Dawnmere (or skips the tutorial as a returning player and exits to the vale), they may join a world shard.

- **Transport:** an isolated `mode=ithren` branch on the existing Fly WebSocket server (`server/ithren.js`, hooked in `server/server.js` *before* the tron/zombie `findRoom` path). `rooms` stays `{ tron: [], zombie: [] }`. Instanced shards overflow to the next room. Existing city, zombie, tron, homefront, and other rooms are untouched.
- **Shard cap:** 24 live players per shard; overflow opens the next shard. No ranked tickets, no paid entry, no rewards economy.
- **Sync:** server-relayed position, yaw, animation clip, folk look, and equipped gear at 10 Hz. Interest management by Dawnmere chunk (Chebyshev radius 2, about the medium load ring).
- **Presentation:** other players use the same folk model + equipped gear and synced clips. Cheap nameplates and chat bubbles (Enter / `/` to say a short line).
- **Authority:** movement is client-sent and relayed in Phase 1 (with sanity clamps). Enemies near players become server-authoritative in a later phase so two people can fight the same camp. Until then, camps are local.
- **Progression:** still **local-device**. A label in the UI says so. A peer disappearing does not rewind your save. Cloud saves remain a later opt-in, same as the RPG slice doc.
- **Robustness:** reconnect to the same shard when possible; otherwise a new one. A simulation test must cover join, interest culling, cap, and reconnect, and must not break existing mode tests.

If this work would delay the first landing, it ships as a second PR on top of the streamed vale. The architecture above is the contract either way.

## Phase 1 (this landing)

1. **Tutorial in Vael Ithren.** The existing ruin becomes a guided first map: prompted steps for move/look, attack, block, dodge, a spell, bow, lockpick, puzzle, loot/equip, and the boss. Skippable, especially for returning players. Finishing (or skipping and walking the exit) climbs out of the Mouth into Dawnmere at first light — an "out of the dark" reveal. The Ember Crossroads remain reachable from the waystone and the leave menu.
2. **Open-world foundation.** Chunk-streamed Dawnmere Vale (≥ 2 × 2 km): heightmap, biomes (forest, hills, meadow, lake/river, road), instanced grass/trees/rocks thinned by tier, a sky, a day/night cycle, fog, and distance LOD. POIs, all original meshes in Phase 1 (no printed secrets; CC0/CC BY only if third-party assets are added later — Quaternius, Kenney, Poly Haven, Sketchfab CC BY via the existing token flow):
   - Ashwick and The Pale Hart, with a few talk NPCs
   - a roadside shrine of the Ember
   - the Mouth of Vael Ithren (ruin entrance / climb-out)
   - Hollow Ford Camp, with enemies
   - the Dawnmere Waystone (fast travel to discovered sites, and a path back to the Crossroads)
   Open-world enemies spawn per chunk (none in the village pad). Compass markers for discovered POIs, a world map, and discovery on approach.
3. **Multiplayer after the tutorial,** as specified above, or immediately following as PR 2.

## Later phases

- More regions and an 8 × 8 km Ithren.
- Server-authoritative world enemies and shared camps.
- Wildlife, horses or striders, more handcrafted interiors (inn rooms, a second dungeon mouth).
- Parties and cosmetic-only drops, still with no real-money rewards.
- Optional cloud saves, never mixed with Eternal Grind.

## Credits (Phase 1)

- **Land, lore, POI architecture, and procedural terrain / vegetation / structures:** original to this project (Burn City / Undercroft).
- **Folk heroes, arsenal, and ruin undead:** existing Undercroft / KayKit / Quaternius credits in `client/undercroft/assets/ATTRIBUTION.md` and `client/city-credits.html`.
- Third-party CC0/CC BY world packs will be listed here and in ATTRIBUTION.md if and when they are actually shipped. Phase 1's countryside is procedural so the vale can land without new binary licenses.

## Measured budgets

Filled after the Phase 1 iPhone 13 / low-tier capture (Playwright + SwiftShader, 2 December 2026). Low-tier 5×5 streaming stays in the playable class on that profile; do not raise the low-tier load radius without a new capture.

| Profile | Load radius | Resident chunks | Terrain tessellation (inner) | Notes (frame / memory) |
|---|---|---|---|---|
| iPhone 13, low | 2 | 25 | 16 | ~20 FPS on SwiftShader, ~130k tris, ~36 MB JS heap. Playable target; device GPU should do better. |
| iPhone 13, medium | 3 | 49 | 24 | Bloom is on; SwiftShader drops to single-digit FPS and is not representative. Use this tier on the device, not the software renderer. |
| Desktop, high | 4 | 81 | 32 | 32-segment terrain, ~3 MB of resident height mesh, shadows on. |
