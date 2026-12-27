# Named citizen voices: approved first static pack

Eight exact existing short public fictional NPC lines, three stable fictional voice assignments, and an offline static playback adapter. Ordinary XRPL city dialogue can play an exact approved utterance when the existing Sound setting is on and the AudioContext is actually running. Roll back with `?npcvoice=0`; Sound off always suppresses playback and retains all subtitles. No model inference, runtime provider, credentials, paid API, generated player conversation or permanent user speech cache in BURN City. No server additions.

| Character | Existing rig | Synthetic US voice | Acting |
|---|---|---|---|
| Mr. Calloway | exec-navy | am_michael | composed, brisk professional |
| Dex | trekker | am_puck | curious outdoors enthusiast |
| Mira Lane | casual-w | af_heart | warm, relaxed waterfront visitor |

The source remains `client/data/citizens/{calloway,dex}.json` and `client/js/beach-visitor-life.mjs`; CPU tests check exact source parity. No AION/server dialogue changes or real-person imitation. Only current visible passive XRPL conversation is eligible, no history replay, free-form/private chat, other cities, combat or ambient overlap. Source captions render first on every device. Multi-sentence or otherwise nonmatching replies stay text-only, including many current composed fallback replies. This is the first named-character pack, not all citizens or general live conversation synthesis.

## Approved receipt and rights

The project owner received and accepted the complete eight-cue listening reel on Dec 26 2026. The immutable intake record `npc-voice-kokoro-candidate.json` retains the original false review status as historical data; the actual reviewed manifest marks only those exact eight rows true. A CPU test verifies all fields and actual assets equal intake, except the approval status. `npc-voice-kokoro-render.json` records file sizes, duration, generation metadata and SHA-256, and checked-in Apache license and attribution accompany the deployed assets in the public asset directory (the Docker build omits docs). Three previously heard character preview waveforms independently matched the actual candidate Calloway meeting, Dex walk, Mira pier clips. No claim that a programmatic metric replaces listening judgment.

- Original Kokoro-82M revision f3ff3571791e39611d31c381e3a41a3af07b4987, Apache-2.0: https://huggingface.co/hexgrad/Kokoro-82M/tree/f3ff3571791e39611d31c381e3a41a3af07b4987
- ONNX export revision 1939ad2a8e416c0acfeecc08a694d14ef25f2231, Apache-2.0: https://huggingface.co/onnx-community/Kokoro-82M-v1.0-ONNX/tree/1939ad2a8e416c0acfeecc08a694d14ef25f2231
- Pinned q8 local CPU generation at 1x via kokoro-js 1.2.1; float mono normalized to 48kbps MP3. No model binaries, dependencies or credentials ship. 8 actual static MP3s total 120112 bytes, 1.752–2.904s.
- Local model SHA fbae9257e1e05ffc727e951ef9b9c98418e6d79f1c9b6b13bd59f5c9028a1478. Selected voice SHAs: af_heart d583ccff3cdca2f7fae535cb998ac07e9fcb90f09737b9a41fa2734ec44a8f0b; am_michael 1d1f21dd8da39c30705cd4c75d039d265e9bc4a2a93ed09bc9e1b1225eb95ba1; am_puck fcf73c989033e9233e0b98713eca600c8c74dcc1614b37009d5450ff4a2274a0.

## Playback constraints

Any re-render with different bytes must receive a new rendering-settings revision and key, never silently overwrite a reviewed key. Exact canonical NPC and cue, stable binding for each selected character voice and settings, content-addressed key, SHA-256 and bounded streamed fetch from same-origin `/assets/npc-voices/<key>.mp3`, no redirect/credentials, exact declared bytes before decode. Unknown/invalid/unreviewed manifest fails closed; maximum 8 clips x96 KiB (768 KiB theoretical bank), 8 seconds each. Lazy import and lazy speech fetch only while Sound is on and current conversation visible, verified bytes in bounded session cache, no service-worker precache or runtime storage for audio. One active clip per client, stops on close, mute, hidden/focus loss, unavailable shared resident or native settings opening (synchronous menu event, not delayed paint). One bounded 100ms local checker while a line is pending/playing only; no idle checker or extra server computation. Original city AudioContext/master, no separate sound output. Sound preference alone is not permission when device needs user gesture. Any error stays caption-only.

Native tests: actual city scene, real desktop and simulated phone browser interactions, actual static approved MP3s, exact mocked public chat response (not actual model dialogue), existing city audio and Sound settings; separate rollback and test-only empty manifest. Testing does not claim physical iOS/Android, real provider dialogue, or broad ambient voice coverage.

## Future batches

Add exact authored public ambient and contextual cues via separate tested integration, stable per-NPC identities and appropriate emotional rendering where validated. Avoid arbitrary user text or privately generated live conversation; new offline lines need explicit individual review/source hashes. Expand gradually within bandwidth, storage and audio-spam budgets; nearby events only, one speaker and interruption/cooldown rules. Roll back if mobile usability regresses.
