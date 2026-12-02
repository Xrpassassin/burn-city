# AION: individual NPC lives

The City previously gave autobiographical visit recall to Maya, Skye and Dex only, behind `?aion=1/2/3`. AION now defaults to mode 3. Each citizen gets a deterministic identity, traits, wake/shift times, personal neighborhood anchor, destination preferences, and an independent route. The existing Three.js instanced and near-model budgets remain in place.

## Coverage

| Population | Identity and actual experience | Movement and constraints |
| --- | --- | --- |
| Street residents and shoppers | Stable IDs, daily routines, successful visits, blocked trips, incident witnesses, nearby social contacts | Individual safe routes, personal arrival offsets, alternate destinations |
| Named citizens, district police and Cinder Crew | Authored identity/schedule, shared learning engine, original district story archive | Individual safe routes to authored jobs and story positions |
| Event officers, fire crews, medics, suspects and spectators | Distinct pooled identities reused across calls; observed assignments/arrivals | Safe routes while retaining emergency scene choreography |
| Ledger guide robots | Unique identity, visit outcomes, personal pace and speaking cadence | Safe tower walks; market facts remain sourced from live token data |
| Airport travelers | Persistent individual identities, completed terminal trips | Independent routes; failed trips release waiting cars with a bounded timeout |
| Traffic and airport drivers / tug operators | Stable identities, road visits, congestion experience or completed assignments | Existing road/apron graphs retained; congestion changes driver route weights |
| Airline, scenic shuttle and banner pilots | Individual identities and completed flight duties | Authored, safe flight corridors and shared flight clocks retained |
| Party-ship pirates, bartender, Blackbeard | Individual identities, observed music/service/greetings; bartender and Blackbeard share identities across venues | Work posts and deck boundaries retained; individual dance rhythms |
| Undercroft and Wilds quest givers | Persistent greetings, completed player help, authored quest state | Authored posts retained so essential quest interactions remain reachable |

This covers City-world human/robot NPC populations and its connected quest-giver hubs. Combat enemies, creature ecology, and multiplayer player avatars retain their own existing simulation; they are not relabeled as civilian personalities.

## What learns

Every actual visit, failure, incident, conversation proximity, or service event updates bounded memory. An incremental reward estimate uses `value += 0.25 * (reward - value)`. Successful visits and social/help outcomes give positive feedback; blocked trips and witnessed danger give negative feedback. This estimate, familiarity, traits and known contacts influence destination utility. Drivers reduce preference for roads on which they have experienced long waits.

An individual can grow familiar with a stop, prefer a different destination after trouble, recognize repeated interactions with the local player, or choose a social stop where known NPCs are present. Perception only records incidents within 18 meters and idle neighbors within 2.6 meters. Looking through the orbit camera does not create a player meeting. Authored backstories remain separate from observed episodes.

This is bounded online game AI, not neural model retraining or autonomous code modification. No AI API requests, API keys, or per-NPC billing are introduced. Learning affects cosmetic behavior, never payments, rewards or ownership.

## Navigation

Navigation uses the existing vendored **Yuka 0.7.8** MIT `PriorityQueue` for an incremental A* search over world coordinates. The project already uses Yuka in the Wilds. The upstream build is unchanged; its license and provenance remain under `client/vendor/yuka`.

- Each actor owns its path, waypoint index, target, retry time and deterministic tie breaker.
- A spatial index inflates circular colliders by the actor radius. Every path edge and movement step checks exact segment/circle clearance. Water checks are sampled along edges. Diagonal corner cuts are rejected.
- Searches yield every 64 expansions; the queue pumps with a nominal 2 ms slice and at most eight generator steps. A single search is capped at 7,000 expansions. These are work bounds, not a measured guarantee of mobile frame time.
- New blocking geometry stops movement. Actors replan with staggered retry delays. Citizens can choose another activity after a failed trip; indispensable authored jobs remain assigned and retry safely.
- A four-second lack-of-progress check requests recovery. Recovery does not teleport or randomly shove NPCs through walls.
- Traffic checks crossing gaps and walk signals, tracks independent walkers, and yields to NPCs as it does to players.

These checks prevent known blocked-route behavior; they cannot guarantee that every future map layout has a reachable destination. Tight passages below grid resolution, disconnected regions, and multiple floors need authored waypoints/navmesh data before free roaming is extended into them. Bar/deck/quest work posts deliberately keep their authored movement constraints.

## Persistence and budgets

Memories persist **per browser/device**, in localStorage, matching the existing client-only City incidents. They are not yet a server-authoritative, shared city history or wallet-synchronized NPC relationships. Different players may observe different histories. Clearing browser data resets learned history; deterministic starting personalities remain reproducible.

Each NPC retains 16 episodes, 16 place summaries and eight relationships. Up to 1,024 identities are registered; saves are batched every 15 seconds and flushed on page hide. Saved JSON is bounded to 1.2 million characters by dropping oldest records. Corrupt storage and quota denial fall back to session memory. No model or draw-call budget increases per personality. Crowd speech tags are limited to four nearby generated citizens.

Developer inspection: `window.__npcLife.stats()`, `.records`, `.navigation().stats`, `.flush()`. `?aion=0` keeps legacy citizen simulation for comparison; existing `?gait=classic` preserves its visual style while event actors still use safe routes.

## Sources and validation

- Yuka upstream: https://github.com/Mugen87/yuka
- Yuka license: https://github.com/Mugen87/yuka/blob/master/LICENSE
- Existing integration: `client/js/wilds-yuka-ai.mjs` and `client/vendor/yuka/PROVENANCE.txt`.
- `npm run test:citizens`: personality divergence, feedback-driven choices, reload persistence/deduplication, bounded/malformed memory, water/obstacles/corner clearance, dynamic replanning and a 40-actor integrated simulation.
- `npm run test:traffic`: road safety and independently routed NPC yielding.
- `npm run test:npc-walk`: existing character motion and bar animation compatibility.

## NPC suggestions for coding assistants

Settings → **NPC ideas · coding feedback** opens an evidence-backed queue. An NPC can propose clearer navigation after repeated failed trips, a quieter routine after witnessed danger, activity variety after repeated visits, or a meeting place for a known NPC friend. Proposals include the NPC identity, retained observations, relevant source files and acceptance checks. Empty histories produce no invented requests.

**Copy for coding AI**, Markdown download and JSON download work with any coding assistant that accepts text/files. Developer automation can read `window.__npcLife.suggestions()` (schema `burn-city-npc-suggestions/1`) or `.exportSuggestions()` (Markdown). This is a portable handoff, not an automatic connection to an unspecified coding service. No messages are sent, repository issues opened, code executed, or permissions granted by NPC feedback. The user or coding agent reviews the report and authorizes any follow-up code changes through the normal workflow.

The report is generated on demand, capped at 60 suggestions (API cap 100), with stable request IDs. It uses this device's existing bounded memory and excludes the local-player relationship from social requests. Suggestions are templated interpretations of observed outcomes, not claims that NPCs possess human desires or an independently trained language model.
