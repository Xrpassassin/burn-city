# Optional BURN City ambient score

Open Settings → Audio → BURN music and turn on **City ambience**. The
music starts only after the existing city sound setting and an actual input
gesture have unlocked the city's AudioContext. The default is off; the
separate ambient slider defaults to 18% (maximum 45%). Existing radio and
city sound preferences remain independent. Disable with the same switch,
or use `?ambient=0` to remove the whole addition. No asset loads until
an eligible public XRPL-city exploration cue is requested.

The first four cues match ordinary city streets, the enabled classical
mausoleum's existing district footprint, the actual beach footprint, and
an active citywide INFAMOUS state. Outside the public city exploration
mode, music pauses; other modes retain their own audio. The score yields
entirely to BURN radio and ducks during actual citizen dialogue. Changes
crossfade over 2.5 seconds after the zone is stable. An individual cue
also has a quiet 6.5-second rest at the end. No provider request, credential,
server-side model or API is present. A local file mismatch or download or
decode failure fails silently and does not retry that cue until the player toggles ambience off and on.

The four original 60-second stereo tracks were **Made with ElevenMusic**.
See `client/assets/ambient-music/NOTICE.txt` for source IDs, licence and
file SHA-256. Gameplay fetches a single verified local MP3 on demand, never
precaches the whole pack. At most two decoded buffers are resident and
audible sources share the existing city master. No music begins on page
load. No binaural tone, therapeutic effect or headphone processing is
claimed; that would be a separate original opt-in audio design.

Native automation exercises actual desktop and simulated mobile input,
original audio decode/actual analyser output, zone transitions using actual
city geometry, active pursuit confirmation, native NPC dialogue, music
radio hand-off (a test-only local original cue), mute, and missing-asset
behavior. The browser test's existing debug placement helper selects real
reachable points to avoid minutes of scripted driving. It does not inject
a fabricated audio graph or zone. Physical speakers/iOS device audio and
subjective music review are separate gates.

Asset paths are content-immutable: when replacing a cue, select a new
versioned path with a new byte count/hash, not an overwrite of an existing
cacheable URL. At the measured 44.1 kHz, 60-second stereo decode, PCM
size is estimated as 21,168,000 bytes per buffer, up to 42,336,000 bytes
for two concurrent buffers; this is *not* a measured heap profile.
The 48 kHz bounded decode permits at most 23,424,000 bytes per buffer.
The complete compressed four-cue pack is 2,882,840 bytes, but assets are
never eagerly precached; only the requested cue is fetched from the
ordinary same-origin HTTP cache. All decoded buffers are detached and
released on mute, radio takeover, or leaving the relevant city mode;
an already-in-flight non-cancelable decode is fenced from playback and
does not permit a second pending decode until it settles.

### Optional headphone texture

The ambience panel includes an independently opt-in Binaural texture toggle, off on every page load. It does not turn on city sound or music; headphones are the user's choice, and no health or entrainment claims are made. The original procedural 220 Hz left / 225 Hz right sine pair is allowed only alongside the playing local score in the existing classical plaza or harbor, never in pursuit, dialogue, radio playback, silence, muted/denied audio or unavailable stereo output. The shared master remains authoritative; the separate texture starts from zero with a gentle fade, is capped at .0009 peak and 6% of measured score RMS, with an independent sample-domain hard ceiling below .001, and stops immediately on safety-gate/explicit off. It uses two oscillator nodes, one stereo merger, one gain and an independent hard-limiter node, no external media request, no new server work or cached file. Existing ElevenMusic track attribution and audio rights remain unchanged; the texture is an original procedural layer, not a generated track.
