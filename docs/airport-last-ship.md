# Airport hull streaming

The existing Orbital Frontier save remembers the last hull that actually flew,
not just the currently fitted hull. Legacy saves use the fitted hull. A saved
choice must still be owned and able to carry current cargo. The fallback is the
current valid fitted ship or the stock CB1; no inventory or cargo is removed.
The marker rides in the existing wallet progress sync where available.

The custom exterior is attached only within 170 m of the local parking pad,
with a 235 m exit radius to avoid flicker, or during City flight. Leaving the
apron unmounts the local mesh. Other players in City airspace use their
existing network hull IDs; the nearby real meshes are instanced and detached
when no longer used. A distant pilot uses a cheap silhouette or is culled.
This does not persist or broadcast other players' parked ships.

The original shared low/full hull pack is fetched only on demand. A browser
retains that one shared asset cache after its first use; leaving the airport
does not repeatedly fetch it or dispose geometry still used by another view.
