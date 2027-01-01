// Presentation only: canonical sector IDs, collision, spawn and co-op state stay in the war core.
// Each ground map is a named site INSIDE its war sector (war-core.mjs SECTORS), so the map name keeps the sector's
// own place name (Iron Drift, Moon Reach, Veil Gate, Veil Shoals …) and never renames the sector itself.
const fields = Object.freeze({
  'burn-drift': ['Iron Drift Relay', 'Iron-dust relay yard', 'relay'],
  'burn-belt': ['Beltline Salvage Yard', 'Asteroid salvage yard', 'relay'],
  'burn-moon': ['Moon Reach Observatory', 'Highlands survey site', 'relay'],
  'ash-field': ['Stonefire Refinery', 'Ashfall ore refinery', 'refinery'],
  'ash-gate': ['Veil Gate Pumpworks', 'Basalt pumping station', 'refinery'],
  'cri-gate': ['Glassline Gateyard', 'Crimson glass flats', 'glass'],
  'cri-shoals': ['Veil Shoals Array', 'Violet salt basin', 'glass'],
});

// Kill switch ?fieldnames=0: every caller falls back to the war sector's own name and the relay look.
const OFF = typeof location !== 'undefined' && new URLSearchParams(location.search).get('fieldnames') === '0';
export function battlefield(sector) {
  if (OFF || !Object.hasOwn(fields, sector)) return null;
  const [name, terrain, style] = fields[sector];
  return { name, terrain, style };
}

// All models are the existing small Kenney CC0 exports (credits in arena/assets/cosmo/ATTRIBUTION.md).
// A single active style per scene: three cached GLBs, no other map's scenery is requested.
const styles = {
  relay: {
    groundAccent: 0xb1c5d5, rock: 0x525c68,
    posts: { A: 'Cargo Pad', B: 'Relay Dish', C: 'Survey Line' },
  },
  refinery: {
    groundAccent: 0x614231, rock: 0x674738,
    posts: { A: 'Intake Pipes', B: 'Power House', C: 'Tank Farm' },
  },
  glass: {
    groundAccent: 0x7a7aba, rock: 0x573e70,
    posts: { A: 'Border Arch', B: 'Signal Tower', C: 'Coolant Bank' },
  },
};
export const battlefieldStyle = style => Object.hasOwn(styles, style) ? styles[style] : styles.relay;
