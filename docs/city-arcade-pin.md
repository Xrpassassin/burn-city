# Pixel Arcade shared physical location
The previously released Pixel Arcade was built in two distinct real places,
depending on graphics quality. This was a player-navigation issue and a blocker
to shared NPC activity. On the pinned XRPL layout (1773016600), use the existing
medium/high storefront and yaw on low too. The medium/high storefront is not
moved. All three facade cabinets, actual door, shop interior, layout/solid walls,
signs and the allocator claim are derived from that one real transform. No
NPC server capabilities, wallet, economy or traffic authority are introduced.

The original low site is retained by the explicit `?arcadepin=0` rollback.
Other scenes, unknown layout versions, unresolved or obstructed slots fail
closed to unchanged legacy placement. All non-arcade CityLife claims, roads,
signal graph and existing buildings remain unchanged. One pre-existing low-tier
sidewalk planter at (-29.2193863, 95.2453105) cannot occupy the new storefront:
its 0.2m trunk collider intersects the 0.5m body of the rightmost cabinet at
(-28.7888698, 95.6071912). Existing street-prop placement omits that planter
without relocating any other prop. No phantom claim or collision at former site.

The original long-route native arcade regression continues to exercise the
rollback route. The separate new native test launches at a nearby surveyed
start, walks with real controls to the shared point, and tests the actual
original NES cartridge and exact return in three quality and screen profiles.
The new before/after actual world comparison verifies the exact sole planter
exclusion and all other existing geometry, lanes, signals and unrelated props.

This is a visual placement dependency only: Skye and other characters still
need separate shared authority, district navigation and activity work.

The new pure placement module is pinned in the service-worker shell. The
standalone browser workflow verifies the actual worker takes over from an
isolated predecessor, removes obsolete caches, and serves exact new and
existing module bytes during a real local transport failure. The fixture
serves synthetic unrelated shell resources, not production asset traffic.
