# The Final Shipment: opening pilot

On a build of this branch, open `/?finalshipment=1` in BURN City. The old
`lastcrate=1` test entry and existing local saves still work. In **The Final
Shipment**, accept the courier job, enter **Games → Space RPG**, and use the
courier log to get clearance after reaching orbit. Dock and enter Burn
Station. The two marked transfer hatches are on the hangar deck ahead of the
player; use the **Courier log** near them to compare both recipients and
confirm once. The selected hatch opens and takes the medicine while the
other stays shut. The log records who received it.

The sequence reuses the normal flight and station. The added dressing is
personal, non-colliding, contains no downloaded models or lights, and is
removed on leaving the hangar. Reduced-motion players see the final state
immediately. It does not change shared navigation, write to the server,
use a wallet, grant rewards, or enable itself without the URL switch.

The active hull is captured on first orbital entry. Browser-local checkpoints
use Web Locks to serialize the choice across tabs; the player must still be
at the hangar marker when the write runs. Refresh starts at the city spawn.
An unfinished delivery resumes on returning to the station; past deliveries
show the settled hatch rather than replaying the scene.

Hark: verify on an actual phone and with two real players on opposite
branches. The hatch and crate payoff is in-engine, but recipient actors,
the shuttle departure itself, an NPC remembering the choice later, and
server/account persistence are not in this draft. Keep those additions on
the shared deck before expanding the opening to more homeworlds.
