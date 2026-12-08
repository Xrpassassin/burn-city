# Full-city planet preview

Landing on Solara or Suiren, by Starline or by flying to the planet, loads that
city as its own world at `/?city=solana` or `/?city=sui`. The old preview plot
on the BURN City map is not used for those two cities. Leaving for another
city replaces the document, which closes that city's presence socket. The
presence room key is the city id (`solana`, `sui`, or `xrpl` for BURN City).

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

## Release gates

The server's enabled landing destinations are authoritative. Direct city URLs
and city presence both use that list; arbitrary or disabled names select the
existing XRPL room. The rail switch is independent: switching off Starline
does not disable a valid orbital landing. Empty city rooms are deleted after
the last client disconnects. City-specific chat history and presence do not
leak between rooms; the shared Ithren and Space game keys are unchanged.

The Ithren entrance records only a recognized departure city in the URL. Exit
uses that city again; direct RPG links without a recognized origin go back to
BURN City. The standalone build strips the web-city return hook.

Verify the three checks together before promoting:

- `node --expose-gc --test test/planet-city-presence.test.cjs` exercises the
  real city room handler with isolated transport and an in-memory chat DB,
  then measures heap after 3,000 guest sessions and checks no empty rooms survive.
- `scripts/universe-starline-browser.mjs` boards in a phone viewport, tests
  BURN/Sol/Sui round trips, an unavailable market, and both release switches.
- `scripts/planet-city-browser.mjs` checks a ship landing plus repeated actual
  Starline travel; it records Chromium heap, retained documents and active
  renderer geometry/texture counts. These are regression checks in Chromium
  with market fixtures, not claims about physical-device GPU memory or Fly
  capacity under a full multiplayer load.
