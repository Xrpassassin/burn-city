# INFAMOUS: Plaza Deck
In [BURN City](https://burn-city-game.fly.dev/?mode=explore), walk to Marshal Vale near the central Plaza (`x=4, z=54`). Speak to the Marshal and confirm **Defy** to enter the deck. Everyone else remains a passive visitor in the same XRPL room. The deck and participants are visible from below; use the camera to look up. Solana and Sui are not in this first rollout.

Use the regular walk controls (WASD/arrows or the on-screen stick). The practice baton is free; the gear wheel still supports directional drag or tap and keyboard G. Rival strikes require both players to have opted in and a clear, short path. An eligible strike lights up the next part of the INFAMOUS title at the first and third accepted strikes; the counter and flame icons identify all three levels. **Stand down** returns you to the street and clears the round. No damage reaches spectators, no carryover between rounds, no payments, rewards, cars, or civilian combat.

The deck reuses one bounded server tick and the existing presence feed, with a maximum of eight active contestants per XRPL room and a 60-second round. Active positions are integrated from direction only, not the ordinary city coordinates clients report. Fixed geometry defines both the deck's visual cover and the server's shape; edge collisions and strike line of sight are authoritative on this deck, not a new authority claim for the wider city. Normal city walking remains unchanged.

## Rollout
Production Fly app `burn-city-game`: on by default for XRPL only. Explicit `CITY_INFAMOUS=0` turns the feature off at application restart/redeploy. Other environments default off; use `CITY_INFAMOUS=1` for staging. A branch merge is not a production verification: check the served revision and health, then test a participant and spectator before announcing live. No other modes or currencies are enabled by this switch.

### Alternate entries

In the XRPL pilot, the designated parked sedan beside the Plaza can trigger INFAMOUS.
Check the sedan first, then choose **Take the sedan · opt into PvP**. Patrol
responds before departure: the entry uses the existing Plaza Deck, not a
drivable stolen vehicle. Loaners and other players' cars are unaffected.

When talking to a nearby city citizen, **Provoke this citizen** gets a warning.
Choose **Push your luck · opt into PvP** within 15 seconds to enter; close the
chat or walk away to back off. Ordinary messages and AI responses are never
inputs to PvP. The room validates the citizen ID, per-connection warning,
fresh walking position, range from the start of the confrontation, and deck
capacity. Citizen proximity itself is checked on the client because their
walking paths are local. Responses to an unfinished confrontation are private.

On touch screens, a slim HUD shows heat, health and shield near the top edge.
**Attack** takes the ordinary **USE** button's spot while the player is on the
deck. It strikes only with the practice baton equipped and an opted-in rival
in range; the button is disabled otherwise. **Stand down** restores the
ordinary city controls.

## Citywide movement preview

Enable only on a test server with `CITY_INFAMOUS=1 CITY_INFAMOUS_STREETS=1`.
Wanted stays active while crossing district boundaries in the XRPL room. The
normal controller still handles terrain, street and shop collision; the server
rejects impossible presence changes and any step through an authored blocker.
Opted-in rivals can damage each other in districts whose blockers are in the
current layout (Plaza and Hub East). Both must report that layout version; a
stale client can watch but not fight. The room never takes blocker geometry
from a client message. Unmapped districts stay out of PvP. Passive players
still see Wanted players and cannot take Wanted damage.
Standing down stays where you are. The roaming timer is five minutes; idle
socket timeout and opt-in protections still apply. No currency changes.

### Shared curb fleet
In the XRPL street pilot, synced curb cars span the hub and eight city sectors.
Approach a marked driver's side with E / USE, then confirm before INFAMOUS
starts. Some cars have one lazily reused NPC model and an authored exit animation.
Only stable, room-owned public curb bays can be claimed. Decorative moving traffic,
personal cars, and garage loaners remain ineligible. Use E / USE again when stopped
to exit; the shared car can be retaken from where it was parked until it resets.
The pilot uses the existing city socket and car batches, not a second simulation
loop. The server owns reservations, proximity, timeout and movement envelopes;
continuous chassis collision remains the existing local simulation. Set
`CITY_INFAMOUS_CURB=0` to disable curb cars independently.

### Start anywhere on foot
When the XRPL citywide pilot is enabled, Settings → Destinations → City activities → INFAMOUS opens a confirmation without changing scene or position. The marshal is optional; car and NPC triggers still work. Cancel leaves you passive. This expands entry, not the verified PvP damage footprint.

### Pulse sidearm rehearsal

Only the XRPL citywide staging room can opt in with
`CITY_INFAMOUS=1 CITY_INFAMOUS_STREETS=1 CITY_INFAMOUS_PULSE=1`. The loaner is
session-only, starts with a loaded cell and finite spare charges, and disappears
when the player stands down. Select it in Gear, then use Fire and Reload.
The city uses the existing credited plasma model and Far Wake's cosmetic
equip/recoil/reload motion. Accepted hits, ammo and reload timing are owned by
the city server. Those hits require an authored district on the current blocker
layout, a clear segment, and an opted-in rival. Driving and passive observation
stay out of the fight.
There are no purchases, persistent inventory changes or wallet actions.

### Whole-city release gate

INFAMOUS starts at the interaction point in the existing city room. The Plaza
is only a temporary hit-validation footprint, not a destination. Keep player
movement, pursuit, traffic and passive observers in that room.

Use one compact, versioned layout of gameplay blockers for the renderer and
the room. Visual quality may change detail, not which solids block movement
or hits. Start from the shared building placement and oriented shop definitions;
index static blockers once per layout, rather than walking scene meshes on the
room tick. Cursor/input and presence messages must not supply geometry.
An older layout can continue spectating; it must not join combat until synced.

Before enabling whole-city hits, compare the room's and clients' geometry in
each district at all graphics tiers. Playtest downtown, a district seam, and
a walk-in shop with two opted-in players and an immune third observer. Confirm
entry and Stand down preserve position, the same doorway behaves on phone and
desktop, solid walls block hits, and room memory and tick time do not regress.
