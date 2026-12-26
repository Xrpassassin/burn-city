# Base city shared traffic prerequisite (XRPL only, opt-in)

Ordinary city traffic should exist before a player enters INFAMOUS. The first
shared building block here reuses the canonical checked isolated inner-ring
sedan and its existing seated courier Elias, not a new city/location/vehicle.
It remains `CITY_SHARED_TRAFFIC_BASE=1` opt-in, independent of whether Wanted
is enabled, and `CITY_SHARED_TRAFFIC=0` explicitly disables it. Explicit legacy
`CITY_SHARED_TRAFFIC=1` keeps its previous citywide and contact flags/timing.
No new claim, contact, reward, attack, destination or parking authority.

The base actor accepts only known seat identity and publishes rolling/holding
phases. Validated actual public curb lease footprints are the only dynamic
server vehicle obstacles supported by this preview. The courier holds before
one of those footprints (including released but not yet reset cars) and
continues after it clears with no travel debt; an existing lease's movement
also checks its swept footprint against the same current courier. The known
base actor participates in existing client driving and pedestrian avoidance
without becoming a local ambient simulation slot. Unknown/private/garage
identities are not shared leases. Invalid occupancy fails closed. Existing
car lease timeout/reset, passive-player safety and other chains stay intact.

This is a small occupancy/road-admission dependency, **not yet general shared
traffic or a complete collision engine**. Client-only ambient cars and private
loaners still lack authoritative shared identities, and NPC pedestrian paths
and all player activity do not yet have shared occupancy scheduling. Because
of those gaps, the passive courier is deliberately not enabled by default.
The isolated ring is not connected to the outer road; the actor remains seated
and does not claim to be parking, visiting a building or transferring ownership.
The next prerequisite is a server-authored generic vehicle/driver registry,
connected route/junction reservation and synchronized occupancy/seat movement,
then shared collision/driver transitions and actual player interaction.

## Empty-room continuity (same process only)

The optional base actor is process-local, not viewer-local: it retains its
canonical courier identity, lane progress and revision when the final XRPL
viewer leaves. A new ordinary room attaches the same actor and analytically
advances the elapsed empty interval using the existing constant lane speed
and checked route. There is no empty-room timer/scan or database. The old
room reference and its lease records are discarded after the final occupied
interval; newly connected guests do not inherit a Wanted state, lease, or
old occupant. If the server process restarts, the base actor starts its normal
authored route again (not durable restart persistence). Legacy explicit
contact/schedule modes remain room-scoped. This is not parking or generic
city-wide vehicle ownership.
