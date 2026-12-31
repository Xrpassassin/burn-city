# AION: individual NPC lives

The City previously gave autobiographical visit recall to Maya, Skye and Dex only, behind `?aion=1/2/3`. AION now defaults to mode 3. Each citizen gets a deterministic identity, traits, wake/shift times, personal neighborhood anchor, destination preferences, and an independent route. Connected clients now read shared, durable NPC experience from the game server; signed-in players retain private familiarity across their own devices. The existing Three.js instanced and near-model budgets remain in place.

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

This is bounded online game AI, not neural model retraining or autonomous code modification. The AION simulation itself makes no AI API requests. The separate, optional **NPC chat** (`server/npc-chat.mjs`, `POST /api/npcs/chat`, see HANDOFF "Talk to City NPCs") calls a model only when its provider key is set (`NPC_CHAT_PROVIDER` gemini by default with `GEMINI_API_KEY`, or anthropic), under per-player, per-IP and global daily caps (`NPC_CHAT=0` kill switch); its chats add bounded `social`/`danger` episodes at place `chat` and moderated chat notes to this same database. Learning affects cosmetic behavior, never payments, rewards or ownership.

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

Connected clients use **shared server history** in the separate `DATA_DIR/npc-world.db` SQLite database. Server-confirmed memories and NPC-to-NPC relationships are common across devices. Account-specific familiarity is stored separately, keyed by a salted account digest, and returned only to that signed-in account. A guest or another wallet does not inherit someone else's greeting history.

Browser-reported visits, blocked trips, witnessed danger, social interactions, music and work need **two distinct authenticated accounts** reporting the same bounded event before changing global history. Repeated reports from the same account (including another device) are one witness. Visit/work receipts are deduplicated per NPC/place/daily activity; other event families use server-time windows plus learning cooldowns. Single-account observations remain unconfirmed and do not alter global personalities. Accounts are not proof of separate human beings; this is corroboration for cosmetic simulation, not a Sybil-proof consensus system.

Validated, collected Ember Bar orders provide direct server evidence. The exact paid-order ID is deduplicated forever, including after restarts. A bounded reconciliation cursor repairs interruptions between drink collection and NPC observation by reading settled orders, without modifying financial state. NPC database failures cannot block a drink purchase/collection.

Public snapshots contain no wallet identities or account-specific familiarity. Old localStorage histories are never imported as trusted server facts. If the API is unavailable or `NPC_SHARED_MEMORY=0`, local gameplay and bounded learning continue offline. Offline observations are not silently replayed as global facts when reconnecting; confirmed state is reapplied. Private server familiarity is excluded from the generic local save, cleared on wallet changes, and restored through authenticated responses.

The server owns memory validation, deduplication and persistence. **NPC physical motion and scripted incident choreography are still rendered/simulated by clients.** This upgrade does not make the entire City's positions or district story branches server-authoritative. Shared-mode routine clocks use the server's Phoenix-time day so clients do not choose schedules from different timezones. Physics/incident synchronization is a separate follow-on.

Each NPC retains 16 episodes, 16 place summaries and eight relationships. Up to 1,024 client identities are registered; offline saves are batched every 15 seconds and flushed on page hide. The server accepts only its canonical named roster and bounded pool IDs. Saved JSON is bounded to 1.2 million characters by dropping oldest records. Corrupt storage and quota denial fall back to session memory. Public sync is incremental (up to 128 changed NPC records per page), polls every 30 seconds, and submits at most 12 observations per 16-second batch. Per-account/IP limits, capped pending claims, and expiry bound unconfirmed input. No model or draw-call budget increases per personality. Crowd speech tags are limited to four nearby generated citizens.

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

**Copy for coding AI**, Markdown download and JSON download work with any coding assistant that accepts text/files. Developer automation can read `window.__npcLife.suggestions()` (schema `burn-city-npc-suggestions/1`) or `.exportSuggestions()` (Markdown). The panel reads shared suggestions when connected and device history in offline mode. `window.__npcLife.fetchSuggestions()` fetches the current server report; the synchronous export remains a local snapshot. A provider-neutral authenticated CLI is also available below. No messages are sent, repository issues opened, code executed, or permissions granted by NPC feedback. The user or coding agent reviews the report and authorizes any follow-up code changes through the normal workflow.

The report is generated on demand, capped at 60 suggestions (API cap 100), with stable request IDs. The online report uses corroborated/server-verified shared memory and excludes private player familiarity. The offline report uses bounded device history. Both exclude the local-player relationship from social requests. Suggestions are templated interpretations of observed outcomes, not claims that NPCs possess human desires or an independently trained language model.

## Coding-tool connection and deployment

`GET /api/npcs/feedback` is a dedicated, read-only machine endpoint. Set **NPC_FEEDBACK_READ_TOKEN** on the game server to a random secret of at least 24 characters, and give the same secret only to the coding environment that should read reports. It is separate from the game admin token and Xaman login, is never embedded in client JavaScript, and grants no write, payment, or deployment access. Without it the machine endpoint returns 503; the ordinary in-game NPC ideas panel remains available.

```sh
# NPC_FEEDBACK_READ_TOKEN is supplied through the coding environment's secret store.
node scripts/npc-feedback.cjs --output npc-feedback.md
node scripts/npc-feedback.cjs --json --output npc-feedback.json
```

The CLI defaults to `https://burn-city-game.fly.dev`, supports `--server http://localhost:PORT` for isolated tests, rejects foreign hosts/credential URLs, sends the credential only as a header, refuses redirects and applies a request timeout. Any coding AI that can run a command or read a file can consume the report; nothing automatically sends a message, opens an issue, executes a suggestion, or deploys a change.

API summary:

| Endpoint | Access | Purpose |
| --- | --- | --- |
| `GET /api/npcs/world?since=REVISION` | Public | Incremental shared NPC history |
| `GET /api/npcs/suggestions` | Public | Shared NPC proposals, without private account data |
| `GET /api/npcs/mine` | Existing Xaman bearer session | This account's private NPC familiarity |
| `POST /api/npcs/observe` | Existing Xaman bearer session | Bounded observations; browser help/payment claims are rejected |
| `GET /api/npcs/feedback` | Dedicated read-only token header | Provider-neutral coding feedback feed |

The database must live on a durable volume. SQLite transactions coordinate processes using the **same database file**; separate Fly machines with separate volumes are separate authorities and are not automatically replicated. A multi-machine deployment needs shared storage or a single designated NPC-memory service before scaling writes across volumes. Keep financial databases/backups separate.

Tests: `npm run test:npc-shared` checks account quorum and deduplication, separate database connections, restart recovery, private cross-device familiarity, wallet changes/auth expiry, offline behavior, receipt reconciliation, the actual HTTP server, read-token protection and CLI output. Existing NPC/navigation/traffic/animation regressions remain under `test:citizens`, `test:traffic` and `test:npc-walk`.

### Two named residents in the ordinary XRPL city

The public BURN City host may default on the bounded Calloway/Dex shared routines only when its existing XRPL citywide authority is admitted. Room visitors receive the same two checked-route actors and bounded civic cause receipts without a feature-specific query. Both remain in the existing world; decisions are role/need/accepted-game-event based, and passive players are not opted into INFAMOUS. Existing officer, social pair, courier, and durable AION store remain individually opt-in; explicitly enabled older previews retain their prior timing unless the routine flag is explicitly enabled. Setting `CITY_SHARED_RESIDENT=0`, `CITY_SHARED_RESIDENT_ROUTINE=0` or `CITY_CIVIC_SIM=0` independently disables the corresponding feature, with no new behavior on other chains. Preview/local hosts do not gain the production defaults. With persistence unset, learned routine evidence remains room/process-local; this is not a cross-restart memory rollout. The normal civic precinct graphics/expanded UI remain separate from the routine's shared actor receipts. Actual deployment must be verified by its public welcome, since explicit server flags may override these defaults.

### Shared role-specific confrontation response

`CITY_SHARED_RESIDENT_WITHDRAWAL=1` adds a bounded choice for the existing
downtown executive Mr. Calloway **only** when authoritative citywide
resident routines and the civic event bridge are active. His accepted
incident memory is compared with his ordinary utility: if it changes
which endpoint of his existing certified plaza lane he would prefer, the
same actor walks there immediately, while the original reaction is still
active. Otherwise the original stationary startled response remains.
The actual routine progress, fatigue and completed visits survive his
reaction, so returning to ordinary activity does not relocate him.
Dex retains his own existing reaction. No new targets, player damage,
financial actions, local authority or geometry are introduced.
This choice defaults on only with the normal deployed XRPL shared resident
routine and civic bridge. Explicit older preview configurations retain their
prior choice unless the flag is explicitly enabled; setting
`CITY_SHARED_RESIDENT_WITHDRAWAL=0` restores the original reaction behavior.
A passive visitor who already has a chat open sees the actual accepted
departure/hold reason, keeps their draft and cannot send while paused.
