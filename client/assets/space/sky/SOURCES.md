# Space sky: source and licence

Baked by `scripts/space-sky/bake.mjs` into `sky-deep.glb` (4096x1024 WebP, desktop) and `sky-deep-lo.glb` (2048x512 WebP, phones). The source is a 4:1 texture on its own sphere mesh, so the mesh and UVs are kept (not an equirect mapping). Supplied by Derrik, Dec 7, 2026.

- This work is based on "Deep Space skybox" (https://sketchfab.com/3d-models/deep-space-skybox-2d87bae35cff40598c859f2163b4b3b0) by Jungle Jim (https://sketchfab.com/jungle_jim) licensed under CC-BY-4.0 (http://creativecommons.org/licenses/by/4.0/)

Changes: node transforms baked, unit radius, outward winding (the City draws it BackSide), texture resized and re-encoded as WebP, unlit.
