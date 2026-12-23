# Web and Steam from one source tree

Do not fork the gameplay or point a Steam executable at the live BURN City URL.
Share simulation, controls, missions, combat, models, and other licensed assets.
Build a separate artifact from an allowlist of required files and build-specific
adapters. The playable web server remains unchanged.

| Boundary | BURN City web | Eventual Steam artifact |
| --- | --- | --- |
| Identity and saves | Existing web account and wallet-based services | Local profiles for offline play; separate Steam identity for online play |
| Worlds and economy | Optional observed on-chain market adapter | Fictional catalogs and in-game credits; no web market provider |
| Money and collectibles | Existing web server only | No wallet code, issuer or treasury routes, settlement, NFT trade, token purchases or bridge back to web commerce |
| Multiplayer | Existing canonical rooms | Connect only to a game-only service interface; no shared web wallet routes or tokens |

## Implemented today: Dawnmere

Generate the existing standalone RPG locally with
`node standalone/dawnmere/build.mjs --out /tmp/dawnmere-release`.
It copies the shared RPG source and selected assets, replaces the web-only
adapters, and fails its forbidden-content scan before writing the output.
`node standalone/dawnmere/test/patches.test.mjs` verifies that boundary.
The standalone workflow runs a browser smoke and rejects external requests.
The multichain pilot workflow also runs the static boundary checks.

## Next: Space

Follow the same allowlist build pattern using the Space movement, missions,
crew and battle modules. Do not package the full city bundle, which still owns
wallet and market clients. Add a clean shell and game-only adapters first,
then test install-to-first-flight, docking, a ground battle, local save/reload
and reconnect with network inspection. Require no calls to the web build or
chain services, even if someone adds a URL query parameter. The current web
flight integration is not a standalone Space build.

See [Steam Direct publishing rules](https://partner.steamgames.com/steamdirect).
This split is a release requirement, not an assurance of Steam approval.
