# Full-city planet preview

The live Starline pilot stays unchanged. A staging server can opt into the new
path with `BURN_UNIVERSE_FULL_CITY_PREVIEW=1`, in addition to the regular
Universe and Starline flags. Staging URLs use `/?planetary=1&city=solana` or
`/?planetary=1&city=sui`.

The app populates the existing BURN City renderer at boot with the selected
market graph. It reuses street and district geometry, approach paths,
collisions, character controls, and the Games menu; it does not instantiate
the former sample surface underneath it.

Sol City and Sui City are rows on `DESTINATIONS` in
`client/js/starline-destinations.mjs`. The `city` field on that row is the
whole template: `chain`, `planet`, `theme`, `dataSource`, `estateIslandId`,
and `currency`. Adding another full city is one new row. Games, HUD and menus
stay the modules BURN City already loads. `getCityCurrency(cityId)` in
`client/js/chain-city.mjs` is the client hook for chain payments. It returns
a placeholder (`placeholder: true`) and does not charge or call a payment API.
Market cards stay in USD. BURN City's own ember tokens are unchanged.

`sharedWorlds: ['ithren', 'space']` on each city points at those destination
ids. Ithren presence is `mode=ithren` and the save is `bcUndercroftRPG`.
Open space presence is `mode=space` in zone `sys:burn`, and the pilot save is
`burn-city.orbital-frontier.v1`. Neither key includes a city or a chain, so
Sol City, Sui City and BURN City join the same shard and the same save. Keep legacy map slot names internal.
Planet asset cards use chain-specific display labels and USD, have no XRPL
trade actions, and do not infer burns or LP locks. Sparse data leaves civic
districts rather than invented tokens. The data is a snapshot, not a live
transaction feed.

Starline from the full-city preview uses the lightspeed transition and moves to
the destination document, so only one active city renderer is in play. Orbital
arrivals use the same destination entry and spawn near the airport. Launching
from a planet puts the ship back near that body's existing coordinates. Native
wallets, payments and Steam are untouched.

Before making the full-city preview public, verify that surface multiplayer
presence is separated across planets (game matchmaking remains shared), that
game return links preserve the departure planet, and that a cold market
outage cannot strand a rider. Also check repeated transitions for retained
browser memory and review all remaining legacy XRP-themed props for clarity.
