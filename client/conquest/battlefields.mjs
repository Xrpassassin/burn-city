// Presentation only: canonical sector IDs, collision, spawn and co-op state stay in the war core.
const fields = Object.freeze({
  'burn-drift': ['Iron Drift Relay', 'Moon-dust relay yard', 'relay'],
  'burn-belt': ['Cinder Salvage Yard', 'Asteroid salvage yard', 'relay'],
  'burn-moon': ['Pale Reach Observatory', 'Highlands survey site', 'relay'],
  'ash-field': ['Redstone Refinery', 'Ashfall ore refinery', 'refinery'],
  'ash-gate': ['Veil Gate Pumpworks', 'Basalt pumping station', 'refinery'],
  'cri-gate': ['Glassline Gateyard', 'Crimson glass flats', 'glass'],
  'cri-shoals': ['Violet Shoals Array', 'Violet salt basin', 'glass'],
});

export function battlefield(sector) {
  if (!Object.hasOwn(fields, sector)) return null;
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
