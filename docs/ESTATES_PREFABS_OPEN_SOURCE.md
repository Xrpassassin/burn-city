# Burn City Estates — Settlement Pieces & Prefabs (open source)

The live in-world **Fallout 4 settlement-style builder** for estate yards and home interiors is driven by one
open catalog file:

- `client/data/estate-settlement-prefabs.json` — pieces + starter prefabs. **License: MIT.**
- Client renderer/builder: `client/js/estates-settlement-builder.mjs`
- Server persistence + live WebSocket sync: `server/estate-settlement-builder.js`

Everything is procedural Three.js geometry (no downloaded models), so a new piece only needs a catalog entry and,
optionally, a mesh recipe in the client.

## Catalog format

```json
{
  "format": "burn-city-estate-settlement-prefabs",
  "version": 1,
  "license": "MIT",
  "pieces": [
    { "id": "timber_wall", "label": "Timber Wall", "category": "walls", "zones": ["yard", "interior"],
      "size": [2, 2.4, 0.16], "material": "wood", "color": "#8a6239", "snap": "edge" }
  ],
  "prefabs": [
    { "id": "prefab_wall_run", "label": "Wall Run", "zones": ["yard", "interior"],
      "pieces": [ { "pieceId": "corrugated_metal_wall", "x": 0, "y": 0, "z": 0, "ry": 0 } ] }
  ]
}
```

| Field | Meaning |
| --- | --- |
| `id` | lowercase `a-z0-9_`, unique |
| `category` | `walls`, `decks`, `billboards`, `interior` (the Build Mode tabs) |
| `zones` | where it may be placed: `yard`, `interior` |
| `size` | `[width, height, depth]` in meters; the piece sits on the ground, centered on x/z |
| `material` | `metal`, `wood`, `concrete`, `glass`, `fabric`, `emissive` |
| `color` | default `#rrggbb` |
| `deck` | `true` if other pieces snap onto its top (decks, platforms) |

Coordinates: meters, lot-local for yards (relative to the plot origin) and room-local for interiors (+z faces the
front door). `ry` is degrees in 45° steps.

## Player blueprints (share by copy/paste)

In Build Mode, **Export JSON** downloads/copies your current build as a blueprint, and **Import JSON** turns any
shared blueprint into a stamp you place like a prefab:

```json
{
  "format": "burn-city-estate-settlement-blueprint",
  "version": 1,
  "license": "MIT",
  "name": "My porch",
  "zone": "yard",
  "pieces": [
    { "pieceId": "wooden_porch_deck", "x": 0, "y": 0, "z": 0, "ry": 0 },
    { "pieceId": "stairs", "x": 0, "y": 0, "z": 2.6, "ry": 180 }
  ]
}
```

Blueprints are limited to 40 pieces per stamp. The server validates every piece against the catalog, the lot/room
bounds, house-footprint clearance (yards) and doorway/spawn clearance (interiors).

## Contributing a prefab

1. Build it in game and use **Export JSON**.
2. Add it to `prefabs` in `client/data/estate-settlement-prefabs.json` with a unique `id` starting with `prefab_`.
3. Run `node server/estate-settlement-builder.test.js` and open a pull request.

## API

| Route | Access |
| --- | --- |
| `GET /api/estates/settlement?propertyId=…&zone=yard\|interior` | public |
| `GET /api/estates/settlement/world` | public, all yard builds with island origins, no wallets |
| `GET /api/estates/settlement/catalog` | public |
| `POST /api/estates/settlement/place`, `place-prefab`, `move`, `delete`, `clear`, `undo`, `redo` | current owner only |

Every successful write is broadcast to connected Estates players as
`{ type: "estate_settlement_update", propertyId, zone, revision, action, items }`. Players inside interiors (where
presence pauses) receive the same message on the read-only `?mode=estates-settlement` listener socket.
