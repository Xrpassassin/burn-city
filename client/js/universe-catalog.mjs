// Stable destination IDs for the flight team. These describe surfaces, not MMO
// shards, wallets, or settlement networks. Never infer a travel route from this table.
const city = (id, label, symbol, color, accent, environment, system, planet, pilot = false, waveTwo = false) =>
  Object.freeze({ id, label, symbol, color, accent, environment, pilot, waveTwo, system, planet, destinationId: 'civilization:' + id });
export const CIVILIZATIONS = Object.freeze([
  city('xrpl', 'BURN City', 'XRP', 0xff602b, 0xffba68, 'Ember skyline', 'X System', 'Ember Prime'),
  city('solana', 'Sol City', 'SOL', 0x9858ff, 0x36fabb, 'Aurora metropolis', 'Solara System', 'Solara', true),
  city('sui', 'Sui City', 'SUI', 0x419bf5, 0xe0f7ff, 'Aquatic terraces', 'Suiren System', 'Suiren', true),
  city('ethereum', 'Ethereum City', 'ETH', 0xaebfd6, 0x9a7afe, 'Silver technological metropolis', 'Aether System', 'Argent', false, true),
  city('avalanche', 'Avalanche City', 'AVAX', 0xe64653, 0xf4f6ff, 'Alpine civilization', 'Frostline System', 'Vesper Peak'),
  city('base', 'Base City', 'ETH', 0x1765ff, 0x7cd8ff, 'Electric metropolis', 'Cobalt System', 'Bluehaven', false, true),
  city('bnb', 'BNB City', 'BNB', 0x303441, 0xf3ba2f, 'Industrial civilization', 'Gilded System', 'Foundry'),
]);
export const civilization = id => CIVILIZATIONS.find(c => c.id === id) || null;
export const PAUSED_UNIVERSE_MODES = Object.freeze(['blacktide', 'eternal-grind', 'homefront']);

// Surface availability is independent of orbital position and orientation.
export const previewCivilizations = (includeWaveTwo = false) => CIVILIZATIONS.filter(c => c.id === 'xrpl' || c.pilot || (includeWaveTwo && c.waveTwo));
