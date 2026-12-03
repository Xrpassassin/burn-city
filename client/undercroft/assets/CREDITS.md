# Dawnmere Vale 2: asset and code credits

This covers what the Dawnmere 2 pass (MMO-style foes, biomes and towns, Dec 2026) added. Everything earlier in the Ruins of Vael Ithren is listed in `ATTRIBUTION.md` next to this file. Every asset below is **CC0 1.0** (public domain): no attribution is required, but we credit the makers anyway. Nothing here is ripped from a commercial game, and nothing is licensed non-commercial only.

| File (in `models/dawnmere/`) | Source | Author | Licence | What we changed |
|---|---|---|---|---|
| `kk_barbarian.glb` (Redcap Brigands and Grimjaw, the Redcap chief; also the shared clip set) | [KayKit Character Pack: Adventurers 1.0](https://github.com/KayKit-Game-Assets/KayKit-Character-Pack-Adventures-1.0) (`Characters/gltf/Barbarian.glb`), also on [itch.io](https://kaylousberg.itch.io/kaykit-adventurers) | Kay Lousberg (kaylousberg.com) | CC0 1.0 (`LICENSE-kaykit-adventurers.txt`) | 21 of 76 clips kept (idle, walk, run, 1H/2H attacks, block, hits, deaths, crossbow aim/shoot, cheer, interact, cast), scale and non-hip translation tracks dropped, resampled; mug and off-hand axe removed; texture resized to 256 px WebP; normals/UVs quantized. At runtime the six body parts are merged into one skinned mesh. |
| `kk_rogue.glb` (Redcap Cutthroats) | same pack (`Rogue_Hooded.glb`) | Kay Lousberg | CC0 1.0 | all clips removed (it plays the barbarian clips: same rig), keeps the hooded body, cape, knife and 1H crossbow; 256 px WebP; quantized |
| `kk_knight.glb` (guards of Fernhollow Crossing and Greywatch Outpost) | same pack (`Knight.glb`) | Kay Lousberg | CC0 1.0 | all clips removed (shared barbarian clips), keeps helmet, cape, 1H sword and round shield; 256 px WebP; quantized |
| `vale_town_kit.glb` (+ `vale_town_kit.json`, the piece list) | [KayKit Medieval Hexagon Pack 1.0](https://github.com/KayKit-Game-Assets/KayKit-Medieval-Hexagon-Pack-1.0) (`Assets/gltf/buildings/green`, `buildings/neutral`, `decoration/props`, `decoration/nature`), also on [itch.io](https://kaylousberg.itch.io/kaykit-medieval-hexagon) | Kay Lousberg | CC0 1.0 (`LICENSE-kaykit-medieval-hexagon.txt`) | 34 pieces (tavern, blacksmith, market, well, windmill, watchtower, two homes, barracks used as the stable, grain field, stage, ruins, walls, wooden fences and gate, tents, crates, barrels, sacks, weapon rack, archery targets, wheelbarrow, lumber, pallet, bucket, green banner, rocks, two mountain outcrops, a tree) merged into one file with gltf-transform, sharing the pack's one palette texture (256 px WebP), positions quantized (KHR_mesh_quantization). At runtime every town is merged into a single mesh with one material (one draw call per place). |

Reused (already credited in `ATTRIBUTION.md`): the alpha wolf Ashmane is the Quaternius wolf (`wild_wolf.glb`) scaled and darkened, and the Thornmother is the Quaternius Easy Enemy Pack spider (`critter_spider.glb`) scaled up; town folk are the Quaternius folk bodies.

## Original work
Terrain (Thornback Heights and its ravine, Eldergrove, Barrowdown, Stillwater Tarn, the East Road and the Greywatch track), the ridged-noise and value-noise code, the town layouts, the foe AI (aggro, leash and evade, social aggro, the alpha's howl, the chief's enrage, the Thornmother's web bursts and brood), the quests and every name and line of writing are original Burn City work. No third-party code was copied.

## Tools
Processed with [glTF Transform](https://gltf-transform.dev) (MIT) and [sharp](https://sharp.pixelplumbing.com) (Apache-2.0); neither ships with the game.
