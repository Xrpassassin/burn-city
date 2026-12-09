# Shared Dawnmere encounters

The Descent Gate and saved Dawnmere entry connect to the existing Ithren shard.
Once both ends support shared combat, that shard spawns and advances one set of
overworld roaming enemies, patrols, camp/grotto foes, named rares, and outdoor
bosses. Players on the same shard see the same health, movement, defeat and
respawn. A disconnected client does not start a second copy of an already joined
fight. New sessions that cannot join a supported server still use local play;
`?solo=1` also opts out. The playable ruin/tutorial, Hollow Ford personal story
encounter and Thornback Deep remain personal instances.

Clients send hit intents for locally resolved swings/projectile collisions. The
shard checks the generation, nearby position, combat mode, cooldown and hit
budget and caps the claimed damage by attack type. Only the shard changes foe
health, broadcasts enemy strikes and confirms qualifying kills. Weapon ownership,
player movement and local XP/loot saves are still client-side; this is not an
anti-cheat proof or a system for paid rewards. A nearby participant who dealt
at least 8% of the foe's health in the last 30 seconds gets credit alongside the
finisher. Observing, entering late or resuming does not award a kill.

The shared AI uses authored spawn locations and kinds, bounded chase/leash,
ranged or melee wind-ups, and per-enemy respawn timers. The personal instances
retain the original full local AI. Shards don't share kill state with one
another and reset on server restart.
