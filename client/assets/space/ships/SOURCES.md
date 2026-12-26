# Space War ship models — sources and licences

Baked by `scripts/space-ships/bake.mjs` (gltf-transform 4.5 + meshoptimizer 1.3 + sharp) into `ships.glb` (desktop) and
`ships-lo.glb` (phones / low tier); `hull-thumbs.webp` is the fallback strip (?shipportraits=0) captured from client/space/ship-portraits.mjs
(128 px per hull, THUMB_ORDER in space-ship-models.mjs); live portraits are rendered in the browser from these GLBs. Acquired Dec 6, 2026.

| Game id | Role | Source model | Licence |
|---|---|---|---|
| raptor | Raptor Interceptor (player hull, interceptor wingmen) | "space ship" by yanix | CC-BY-4.0 |
| talon | Talon Fighter (player hull, fighter wingmen) | "space ship" by wildcake | CC-BY-4.0 |
| prospector | Prospector Hauler | Quaternius Imperial (Green) | CC0 1.0 |
| warden | Warden Gunship (gunship wingmen) | Quaternius Insurgent (Blue) | CC0 1.0 |
| mender | Mender Support (support wingmen) | "Space Ship" by yacinebel | CC-BY-4.0 |
| vanguard | Vanguard Carrier | Quaternius Pancake (Green) | CC0 1.0 |
| striker | Striker Heavy Fighter (tier III fighter line, added Dec 26 2026) | Quaternius Striker (Blue) | CC0 1.0 |
| zenith | Zenith Battlecruiser (tier II gunship line, added Dec 26 2026) | Quaternius Zenith (Blue) | CC0 1.0 |
| cor-skiff / cor-brute | Rust Corsairs | Quaternius Bob / Spitfire (Red) | CC0 1.0 |
| rai-dart / rai-hex | Veil Raiders | Quaternius Dispatcher / Omen (Purple) | CC0 1.0 |
| syn-lancer / syn-dread | Iron Syndicate | Quaternius Challenger / Executioner (Orange) | CC0 1.0 |

CB1 Explorer keeps the existing CB1 model (assets/space/cb1.gltf, credited in city-credits.html).

## CC-BY-4.0 credits (copied from each model's license.txt)

- This work is based on "space ship" (https://sketchfab.com/3d-models/space-ship-356a3acb00164c698d657146caa5ebf3) by yanix (https://sketchfab.com/yanix) licensed under CC-BY-4.0 (http://creativecommons.org/licenses/by/4.0/)
- This work is based on "space ship" (https://sketchfab.com/3d-models/space-ship-91aad43c4a7449278d10c362aeac1c12) by wildcake (https://sketchfab.com/wildcake) licensed under CC-BY-4.0 (http://creativecommons.org/licenses/by/4.0/)

- This work is based on "Space Ship" (https://sketchfab.com/3d-models/space-ship-75443bb3a8914533afa350b742ad1fb0) by yacinebel (https://sketchfab.com/yacinebel) licensed under CC-BY-4.0 (http://creativecommons.org/licenses/by/4.0/)

Supplied by Derrik as Sketchfab downloads (license.txt in each archive). Changes: merged to one primitive, Talon canopy glass
(blend material), Mender engine plumes and metal/roughness maps dropped, Mender's 4 materials packed into one atlas (8K hull texture → 1024/512, brightened ×1.6, red trim copied to an emissive map; ring + small parts as flat colours), simplified, textures resized and re-encoded as WebP, meshopt-simplified/reordered and quantised (KHR_mesh_quantization).

## Quaternius — Ultimate Spaceships Pack (CC0 1.0)

- Source: https://quaternius.com/packs/ultimatespaceships.html (licence: CC0 1.0, https://creativecommons.org/publicdomain/zero/1.0/)
- Files taken from the GitHub mirror https://github.com/yolanother/QuaterniusUltimateSpaceships @ c005a95cd2166989a3a8a115e2f401d69fab580e
  (`<Ship>/glTF/<Ship>.gltf` + `<Ship>/Textures/<Ship>_<Colour>.png`; the mirror's License.txt states CC0 1.0 Universal).
- Credit Quaternius (requested, not required by CC0).

## Build tools

meshoptimizer 1.3 (MIT) and gltf-transform 4.5 (MIT) at build time only; nothing vendored at runtime. EXT_meshopt_compression is NOT used because the City CSP has no `wasm-unsafe-eval` (the decoder is WebAssembly).
