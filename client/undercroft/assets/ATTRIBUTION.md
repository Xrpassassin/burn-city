# Ruins of Vael Ithren (Undercroft RPG): asset credits

All gameplay code, the map, the HUD, the lighting/fog shaders, the procedural sound and all names and writing are original Burn City work. No assets, names or logos from any commercial RPG are used.

| Files | Source | Author | Licence | Changes |
|---|---|---|---|---|
| models/folk/folk_m.glb, folk_f.glb (hero bodies, heads, hair, beards) | [Universal Base Characters](https://quaternius.itch.io/universal-base-characters) (Standard) | Quaternius (quaternius.com) | CC0 1.0 | body trimmed to the head and neck, hairstyles kept as separate rigged parts, textures resized to 512 px WebP, vertex data quantized |
| models/folk/folk_m.glb, folk_f.glb (outfits) | [Modular Character Outfits – Fantasy](https://quaternius.itch.io/modular-character-outfits-fantasy) (Standard: Peasant and Ranger) | Quaternius | CC0 1.0 | merged per outfit, ranger hood removed, textures resized to 512 px WebP; steel armour is a tinted variant made in code |
| models/folk/folk_anims.glb | [Universal Animation Library](https://quaternius.itch.io/universal-animation-library) and [Universal Animation Library 2](https://quaternius.itch.io/universal-animation-library-2) | Quaternius | CC0 1.0 | 41 clips kept (idle, walk, jog, sprint, sword attacks, punches/stabs, tree-chop swing, block, shield, pistol aim/shoot/reload re-used for bows and crossbows, overhand throw, cast, hits, roll, death, interact), rotation-only tracks shared by every folk |
| models/arsenal.glb (swords, sabre, claymore, greatsword, axes, war hammer, maul, daggers, spear, bows, arrow, shields) | [Lowpoly Medieval Weapons](https://quaternius.com/packs/medievalweapons.html) ([OpenGameArt](https://opengameart.org/content/lowpoly-medieval-weapons)) | Quaternius | CC0 1.0 | 23 models baked into one file: material colours moved to vertex colours, normals dropped (flat shaded), welded and quantized, bowstrings replaced by a live line, scaled to real lengths |
| models/critter_spider.glb, critter_rat.glb | [Easy Enemy Pack](https://quaternius.com/packs/easyenemy.html) | Quaternius (quaternius.com) | CC0 1.0 | spider and rat kept from the pack, unused clips dropped, welded, pruned and quantized |
| models/dungeon_props.glb | [KayKit Dungeon Remastered 1.0](https://kaylousberg.itch.io/kaykit-dungeon-remastered) | Kay Lousberg | CC0 1.0 | 26 props merged into one file, textures resized to 512 px WebP |
| tex/white_sandstone_blocks_02_* | [Poly Haven](https://polyhaven.com/a/white_sandstone_blocks_02) | Poly Haven | CC0 1.0 | 1K diffuse/normal/ARM re-encoded as WebP; 512 px diffuse for the low tier |
| tex/stone_tiles_02_* | [Poly Haven](https://polyhaven.com/a/stone_tiles_02) | Poly Haven | CC0 1.0 | as above |
| tex/rock_wall_08_* | [Poly Haven](https://polyhaven.com/a/rock_wall_08) | Poly Haven | CC0 1.0 | as above |
| tex/marble_01_* | [Poly Haven](https://polyhaven.com/a/marble_01) | Poly Haven | CC0 1.0 | as above |
| fonts/Cinzel.woff2 | [Cinzel](https://github.com/NDISCOVER/Cinzel) | Natanael Gama | SIL OFL 1.1 | subset to Latin, WOFF2 |
| fonts/EBGaramond*.woff2 | [EB Garamond](https://github.com/octaviopardo/EBGaramond12) | Georg Duffner, Octavio Pardo | SIL OFL 1.1 | subset to Latin, WOFF2 |

Reused from the Ember Crossroads (see `../../assets/underground/ATTRIBUTION.md`, CC BY 4.0 Sketchfab models): the lumen crystal ("Ice Cluster (free)" by chrismartin1337), "Pile of Skulls" by Abimael Gonzalez and "Forgotten Skull" by Nick Scott.

The Quaternius files were taken from the CC0 copies in [kirbycope/godot-3d-player-controller-v2](https://github.com/kirbycope/godot-3d-player-controller-v2) (which ship Quaternius's CC0 licence file). Race features (pointed ears, tusks, cat ears, muzzle and tail, horns, crest and lizard tail, fur stripes and scales) are procedural Burn City work.

The staff, crossbow, crossbow bolt, quiver and throwing knife are procedural low-poly pieces made in-house (client/undercroft/arsenal.js) in the same flat vertex-coloured style; the arms/hand IK that puts every weapon in both hands, the bow draw, spear thrust and crossbow aim are procedural layers over the CC0 clips.

Humanoid undead (risen sentinels, bone marksmen, ashen draugr, lumen wraiths, bone thralls and the Hollow King) reuse the folk body and Universal Animation Library clips; their bone limbs, skulls, crowns and glowing sockets are procedural Burn City work, and they carry the same Quaternius weapons as the heroes. No Mixamo animations are used.


## Dawnmere Vale / Ithren (open world)

The 2 × 2 km first region of Ithren — heightfield, biomes, road and river, instanced trees, sky and day/night, the village of Ashwick, the Pale Hart, the Wayside Shrine, Hollow Ford Camp, the Mouth of Vael Ithren and the Dawnmere Waystone — is original procedural and low-poly work made in-house for Burn City. No third-party world packs ship in this phase. Folk heroes and undead reavers in the vale reuse the credits above.

## Dawnmere Vale: nature kit and wildlife (MSBC-17)

| File | Source | Author | Licence | Changes |
|---|---|---|---|---|
| models/dawnmere/dawnmere_nature.glb (pines, birches, broadleaf trees, bushes, flowers, grass tufts, rocks, fence, carts, bonfire) | [Pine](https://poly.pizza/m/79gmlLnweB), [Pine](https://poly.pizza/m/Zt62gceKXZ), [Birch Trees](https://poly.pizza/m/R7qMWzb7nk), [Trees](https://poly.pizza/m/etFGNvsiFv), [Bush](https://poly.pizza/m/EoTERLq3z2), [Bush with Flowers](https://poly.pizza/m/U1ymDy8tbY), [Flower Group](https://poly.pizza/m/hfPzQAedOe), [Flowers](https://poly.pizza/m/NBUxHir6FJ), [Tall Grass](https://poly.pizza/m/JSIYtscPmP), [Grass](https://poly.pizza/m/UGTOzcO3P2), [Rock Large](https://poly.pizza/m/54jZKTAt5p), [Rocks](https://poly.pizza/m/gYhoEOKItJ), [Fence](https://poly.pizza/m/e02PFKKhbr), [Cart](https://poly.pizza/m/l7bDe7ak6j), [Broken Cart](https://poly.pizza/m/NBDHe8J7f9), [Bonfire](https://poly.pizza/m/Azj9hJwwwG) (poly.pizza; Stylized Nature / Ultimate Nature / Farm packs) | Quaternius (quaternius.com) | CC0 1.0 (Public Domain) | 19 models baked into one file: solid textures sampled into vertex colours, foliage cards keep a 256 px WebP alpha texture (at most two materials per model), decimated with meshoptimizer, rescaled to world heights; wind sway and per-chunk instancing are Burn City code |
| models/dawnmere/wild_wolf.glb, wild_boar.glb, wild_stag.glb, wild_bunny.glb, wild_fish.glb | [Stag](https://poly.pizza/m/tQdzbZ1Cmw), [Wolf](https://poly.pizza/m/P1gU3Qkr9r), [Pig](https://poly.pizza/m/TNvG3QUFlp), [Bunny](https://poly.pizza/m/irZjWFARyl), [Fish](https://poly.pizza/m/BEcU9rjiAq) (poly.pizza; Ultimate Animated Animals / Farm Animals) | Quaternius | CC0 1.0 (Public Domain) | unused clips dropped, textures resized to 256 px WebP, quantized; the boar is the Quaternius pig, scaled in code |

Birds, butterflies, fireflies, splash rings, rarity glows, loot beams, cache sparkles and the grotto layouts are procedural Burn City work.

## Dawnmere atmosphere (original)

- `soundscape.js`, `sfx.js`: ambient wind, birds, water, insects, rain, surface footsteps, convolution reverb and adaptive music (explore / inn / dungeon / combat) are procedurally synthesized with WebAudio at runtime. Original Burn City work; no audio files, samples or third-party recordings.
- `weather.js`: rain streaks, Mirrorwater fog, sun shafts and torches are original code and geometry.
- `ashwick-life.mjs`: Ashwick NPC schedules, greetings and gossip are original writing.
- `ashwick-quests.mjs`: Ashwick quests, dialogue, Odran's letter and the dialogue view are original writing and code.
- `ithren-lore.mjs`: Ithren books and notes, containers, loot bundles and bone chips are original writing, code and geometry.
- `pale-hart.mjs` / `pale-hart.js`: The Pale Hart interior (hearth, bar, tables, benches, alcove bed) is original low-poly geometry. Senn's lute tune is synthesized with WebAudio at runtime (no samples). Odran, Millie and Harl reuse the Quaternius CC0 folk bodies and clips already credited above. No new third-party meshes or audio files.

## Dawnmere Vale 2 (MMO-style foes, biomes and towns, Dec 2026)

KayKit Medieval Hexagon pieces by Kay Lousberg, CC0 1.0 (towns). The Redcaps and town guards are the heroes' Quaternius folk bodies and weapons (CC0, above) with original headgear (`vale-gear.js`); the KayKit Adventurers bodies they first used were removed on Dec 3, 2026. Full table with sources and changes: [`CREDITS.md`](CREDITS.md).
