# The Final Shipment: opening pilot

On a build of this branch, open `/?finalshipment=1` in BURN City. The old
`lastcrate=1` test entry and existing local saves still work. In **The Final
Shipment**, accept the courier job, enter **Games → The Far Wake**, and use the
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
the shuttle departure itself, and server/account persistence are not in this draft. Keep those additions on
the shared deck before expanding the opening to more homeworlds.

After leaving and entering again, approach Dock Chief Ivo Rask on the west
side of the hangar. Use **Shipment follow-up** or **E** while near him. His
line describes both who got help and who had to wait. The regular Hangar
and Talk buttons remain. It reads your earlier choice, never writes or
shares it, and is absent on the first delivery visit or with no valid save.

Next faction design, not active here: use a signed, event-keyed change per
affected faction, not one universal morality number. Start with a unit
scale of 1 for local favors, 3 for mission-level commitments, and 6 for
major rescues or betrayals. Clamp faction standing, cap repeatable sources,
and apply a consequential event only once on the server. Map the medic and
runner to real faction interests before changing any live standings.
For this mission, a provisional example is clinic +3 / runners −1 for a
local delivery, or runners +3 / clinic −1 for a cold-route delivery, with
unaffected groups unchanged. These are proposed role labels, not new live
factions. A delay is not a betrayal. Store authoritative story events before
deriving totals, so balancing the weights later does not require rewriting
players' histories. Test new thresholds against visible consequences
(dialogue first, optional favors later), not shared-door access.

Existing Far Wake standing already spans −100 to +100, with the first
standing-based join threshold at +25 and a standard convoy escort at +4.
Keep new story events compatible with that scale instead of introducing
a second meter. Burn League, Rust Corsairs and Ember Covenant should only
react to choices that materially affect them.
