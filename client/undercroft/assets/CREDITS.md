# Dawnmere Vale 2: asset and code credits

This covers what the Dawnmere 2 pass (MMO-style foes, biomes and towns, Dec 2026) added. Everything earlier in the Ruins of Vael Ithren is listed in `ATTRIBUTION.md` next to this file. Every asset below is **CC0 1.0** (public domain): no attribution is required, but we credit the makers anyway. Nothing here is ripped from a commercial game, and nothing is licensed non-commercial only.

| File (in `models/dawnmere/`) | Source | Author | Licence | What we changed |
|---|---|---|---|---|
| `vale_town_kit.glb` (+ `vale_town_kit.json`, the piece list) | [KayKit Medieval Hexagon Pack 1.0](https://github.com/KayKit-Game-Assets/KayKit-Medieval-Hexagon-Pack-1.0) (`Assets/gltf/buildings/green`, `buildings/neutral`, `decoration/props`, `decoration/nature`), also on [itch.io](https://kaylousberg.itch.io/kaykit-medieval-hexagon) | Kay Lousberg | CC0 1.0 (`LICENSE-kaykit-medieval-hexagon.txt`) | 34 pieces (tavern, blacksmith, market, well, windmill, watchtower, two homes, barracks used as the stable, grain field, stage, ruins, walls, wooden fences and gate, tents, crates, barrels, sacks, weapon rack, archery targets, wheelbarrow, lumber, pallet, bucket, green banner, rocks, two mountain outcrops, a tree) merged into one file with gltf-transform, sharing the pack's one palette texture (256 px WebP), positions quantized (KHR_mesh_quantization). At runtime every town is merged into a single mesh with one material (one draw call per place). |

## The Redcaps and the town guards (realistic bodies, Dec 3, 2026)
The Redcap Brigands, Redcap Cutthroats, Grimjaw the Redcap chief and the guards of Fernhollow Crossing and Greywatch Outpost first shipped as KayKit Adventurers bodies (CC0, big-headed and stylised). Derrik asked for more realistic ones, so they are now the **same realistic folk bodies the heroes use** (no new download; the three KayKit character files were removed, about 1.1 MB less):

| What | Source | Author | Licence | What we changed |
|---|---|---|---|---|
| Bodies, outfits, hair, beards (`models/folk/folk_m.glb`) and every clip (`models/folk/folk_anims.glb`) | Quaternius [Universal Base Characters](https://quaternius.com/packs/universalbasecharacters.html), [Modular Fantasy Outfits](https://quaternius.com/packs/modularcharacteroutfitsfantasy.html) and [Universal Animation Library](https://quaternius.com/packs/universalanimationlibrary.html) (already in the game, see `ATTRIBUTION.md`) | Quaternius | CC0 1.0 | at runtime (`vale-gear.js`): outfits tinted (brigands' rough tunics, cutthroats' dyed-dark leathers, Grimjaw's and the guards' plate in dark iron and bright steel), Grimjaw scaled to a bigger, broader frame, and each body's skinned parts with the same look merged into one skinned mesh (fewer draw calls) |
| Weapons: hand axe, crossbow and bolts, great axe, arming sword, round and heater shields (`models/arsenal.glb`) | Quaternius [Medieval Weapons Pack](https://quaternius.com/packs/medievalweapons.html) (already in the game; the crossbow and bolt are original low-poly pieces) | Quaternius | CC0 1.0 | none |
| Headgear: the Redcaps' red knit caps, the cutthroats' hoods, cowls and cloth masks, Grimjaw's iron-banded cap and fur mantle, the guards' steel kettle-hat helms | original (`vale-gear.js`, procedural geometry) | Burn City | original | n/a |

Reused (already credited in `ATTRIBUTION.md`): the alpha wolf Ashmane is the Quaternius wolf (`wild_wolf.glb`) scaled and darkened, and the Thornmother is the Quaternius Easy Enemy Pack spider (`critter_spider.glb`) scaled up; town folk are the Quaternius folk bodies.

## Original work
Terrain (Thornback Heights and its ravine, Eldergrove, Barrowdown, Stillwater Tarn, the East Road and the Greywatch track), the ridged-noise and value-noise code, the town layouts, the foe AI (aggro, leash and evade, social aggro, the alpha's howl, the chief's enrage, the Thornmother's web bursts and brood), the quests and every name and line of writing are original Burn City work. No third-party code was copied.

## Tools
Processed with [glTF Transform](https://gltf-transform.dev) (MIT) and [sharp](https://sharp.pixelplumbing.com) (Apache-2.0); neither ships with the game.

## Music (Dec 4, 2026)
**Music by Derrik Hicks.** "Whispers of the Wilderness" plays while you explore Dawnmere Vale and "Beneath the Hollow" during combat in its forests (`vale-music.js`, files in `client/music/wilds/`, shared with the City's Wilds). Derrik owns the rights and approved their use in the RPG and its standalone build; they are not under an open licence (the standalone ships `LICENSES/MUSIC.txt`). Kill switch `?valemusic=0` returns the procedural score.

## The living vale (Dec 4, 2026)
Grass and wildflower fields, clouds, stars, the moon, the sun glow, ground variation and water ripples (`vale-dress.js`) are original procedural work (geometry, canvas textures and shader code written for Burn City). No third-party assets or code.

## UI icons (Dec 5, 2026)
The icons in the HUD, menus, vendor windows and dialogs (`icons.js`, inline SVG; they replace emoji that render as empty boxes on systems without an emoji font) are from [game-icons.net](https://game-icons.net) ([github.com/game-icons/icons](https://github.com/game-icons/icons)), licensed **CC BY 3.0** (https://creativecommons.org/licenses/by/3.0/): crossed-swords, breastplate, crystal-shine, power-lightning, stopwatch, skeleton-key, claw-hammer, pocket-bow, castle, drop, fox-head, bull, lantern-flame, scroll-unfurled, book-cover, sword-spin, wind-slap, round-bottom-flask, skull-crossed-bones, pointing, cycle by **Lorc**; two-coins, speaker, hamburger-menu, sparkles by **Delapouite**; hearts, bullseye by **Skoll**; fire, health-normal by **Sbed**; round-shield by **Willdabeast**; dodge by **Felbrigg**. Change: path data rounded to one decimal and drawn in the text colour.

## Townsfolk polish (Dec 5, 2026)
Door light, lit windows, barks and small talk (`vale-town.js`, `vale-routines.mjs`, `vale-banter.mjs`), the item comparison tooltip and the rarity sheen on weapons in hand are original work; no third-party assets.

## Self-learning foes (Dec 5, 2026)
The self-learning foes (`foe-learn.mjs`, `foe-learn.js`, the duel sim `foe-learn-sim.mjs`) are original Burn City code: a player-habit model, a contextual multi-armed bandit using Thompson sampling (Thompson, 1933) with Beta posteriors and Gamma sampling by the Marsaglia–Tsang method (2000), and a capped difficulty director. These are published algorithms implemented from scratch; no third-party code or library was copied or added, and nothing calls a paid or online AI service. Everything runs on the player's device.
