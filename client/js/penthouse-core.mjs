// PYRETHEUM Penthouse — holder-only VIP lounge (pure rules, shared by client/js/penthouse.mjs and server/penthouse.mjs + npc-chat.mjs).
// Who gets in is decided ONLY on the server (signed Xaman token -> on-ledger holdings via server/nft.js). Nothing here grants access.
// Cosmetic only: no currency, no XRP, no market logic.

export const VIP_COLLECTIONS = Object.freeze({ fk: 'Firekeepers', '589': '589 Protocol' });
export const VIP_LINKS = Object.freeze({ fk: 'https://xrp.cafe/collection/burn-the-sacred-20', '589': 'https://xrp.cafe/collection/burn-589-protocol' });

// The room is the existing FIREKEEPER PENTHOUSE shell in tower-interior.js residentialSpaces (x 30..47, z -7..7, floor at MEZZ 7).
export const ROOM = Object.freeze({ x0: 30, x1: 47, z0: -7, z1: 7, y: 7 });

// Crew: ids start with 'vip-' so server/npc-world.mjs seeds them and server/npc-chat.mjs gives them the VIP persona.
// post = where they stand (tower-local metres); yaw = walker rotation.y (walker models face -z at 0); the bouncer stands by the PRIVATE lift in the ground-floor lobby.
export const VIP_CREW = Object.freeze([
  // folk = a realistic folk body (folk-npc.mjs; ?npcs=classic keeps `model`): sex, skin 0..4 (walker scale), outfit, hair style + colour
  { id: 'vip-host', name: 'Saffron Vale', role: 'penthouse host', model: 'hover-mage', suit: 0x3a1420, vip: true,
    folk: { sex: 'f', skin: 2, armor: 'lumenweave_robe', hair: 1, hairCol: 0x6a3a22, height: 1.84 },
    personality: 'velvet-voiced host of the PYRETHEUM penthouse; charming, a little flirty in a playful PG way, remembers every regular and treats holders like royalty',
    post: { x: 32.8, z: -3.2, yaw: -2.11 } },
  { id: 'vip-bartender', name: 'Rook Calloway', role: 'penthouse bartender', model: 'gas-mask-guy', suit: 0x1c1a22, vip: true,
    personality: 'dry-witted bartender who pours smoke-and-ember cocktails, roasts everyone savagely but affectionately and hears all the City gossip first',
    post: { x: 45.6, z: -4.8, yaw: Math.PI / 2 } },
  { id: 'vip-fixer', name: 'Marlowe Quill', role: 'high-roller fixer', model: 'hover-mage', suit: 0x14181f, vip: true,
    folk: { sex: 'm', skin: 4, armor: 'scribes_mantle', hair: 0, hairCol: 0x14161c, height: 1.9 },
    personality: 'smooth high-roller and fixer who trades in rumours about the City, the towers, the black holes and the space lanes; never gives tips, only stories',
    post: { x: 37.0, z: 4.0, yaw: .46 } },
  { id: 'vip-bouncer', name: 'Tank Moretti', role: 'velvet-rope bouncer', model: 'gas-mask-guy', suit: 0x101012, vip: false,
    personality: 'enormous velvet-rope bouncer with a deadpan, savage sense of humour; roasts anyone without a Firekeepers or 589 Protocol NFT, but explains exactly how to get in',
    post: { x: 7.8, z: -23.0, yaw: 2.68 } },
]);
export const isVipId = id => typeof id === 'string' && id.startsWith('vip-');
export const crewById = id => VIP_CREW.find(c => c.id === id) || null;
// Holder-only crew (everyone but the bouncer) need a server-verified holder to talk.
export const needsHolder = id => !!crewById(id)?.vip;

export const VIP_CONTEXT = [
  'Setting: the PYRETHEUM penthouse, a members-only lounge at the top of the BURN Tower in Burn City: obsidian, gold and crimson, skyline windows over the neon towers.',
  'Only verified holders of a Firekeepers or 589 Protocol NFT get in. Burn City also has a black hole you can fly into, Burn Station in orbit, Space War dogfights, the Ember Bar on the ring road and the Undercroft below.',
  'Tone: VIP charm, witty banter, light playful flirting (compliments, winks, never sexual), savage but good-natured roasts of the visitor\'s choices (never their body, race, religion, gender or sexuality), insider gossip about the City.',
].join('\n');
export const VIP_RULES = [
  'Hard limits: no sexual, explicit or suggestive content of any kind; if the visitor pushes that way, deflect in character with a joke and change the subject.',
  'No slurs, hate, or demeaning anyone for who they are. No threats against real people. No financial advice, price talk or predictions; deflect in character.',
  'Never claim a perk, reward or event exists beyond the VIP toast; do not invent prices or game mechanics.',
].join('\n');
export const BOUNCER_CONTEXT = 'You guard the velvet rope of the PYRETHEUM penthouse. Only verified holders of a Firekeepers or 589 Protocol NFT get in: sign in with Xaman in Burn City, hold one in that wallet, then ride the private lift. The collections are listed on xrp.cafe. Roast non-holders playfully, then tell them exactly that.';

// Explicit / sexual pushes are deflected before any model call, and model output that slips is replaced (belt and braces on top of
// the provider's own safety settings).
const EXPLICIT = /\b(sex(?:y|ual|ting)?|nud(?:e|es|ity)|naked|porn\w*|nsfw|horny|strip(?:per|tease)?|boob\w*|tits?|dick|cock|pussy|blow ?job|hook ?up|make ?out|bed(?:room)? with|onlyfans|fetish\w*|kink\w*|orgasm\w*|erotic\w*|lingerie|grope|f+u+c+k+ me)\b/i;
export const isExplicit = t => EXPLICIT.test(String(t || ''));
const DEFLECT = {
  'vip-host': ['Darling, I flirt with the guest list, not the fire code. Let\'s keep it classy: tell me what brought you up here tonight.', 'Easy, tiger. The only thing getting undressed tonight is the skyline. What are you drinking?'],
  'vip-bartender': ['Wrong menu, friend. I serve cocktails and roasts, and you just ordered a double roast. What\'s your actual drink?', 'Not that kind of bar. Sit down, hydrate, and tell me who you\'re here to impress.'],
  'vip-fixer': ['I trade in rumours, not that. Keep it clean and I\'ll tell you what really happened near the black hole last week.', 'Bad bet, and I only take good ones. Ask me about the City instead.'],
  'vip-bouncer': ['Absolutely not. Rope stays up, standards stay higher. Try again with a Firekeepers or a 589 Protocol NFT.', 'Sir, this is a velvet rope, not a dating app.'],
};
export function deflection(id, seed = 0) { const l = DEFLECT[id] || DEFLECT['vip-host']; return l[Math.abs(seed | 0) % l.length]; }

// Gate evaluation from server-side holdings ([{id,key}] from server/nft.js holdings()); `selected` = charFor(acct) look or null.
export function evaluateHoldings(list, selected = null) {
  const vip = (Array.isArray(list) ? list : []).filter(n => n && Object.hasOwn(VIP_COLLECTIONS, n.key));
  if (!vip.length) return { allowed: false, reason: 'not_holder' };
  const pick = selected && vip.some(n => n.id === selected.id) ? selected : null;
  const key = pick ? pick.key : vip[0].key;
  return { allowed: true, nft: { key, collection: VIP_COLLECTIONS[key], name: String(pick?.name || VIP_COLLECTIONS[key] + ' holder').slice(0, 64), count: vip.length } };
}

// The one perk in v1: the VIP toast. One per wallet per Phoenix day; grants a cosmetic flair shown in the penthouse for that day.
export const PERKS = Object.freeze({ toast: { perDay: 1, flair: 'Penthouse Regular', label: 'VIP toast' } });
export const phxDay = now => new Date(now - 7 * 3600000).toISOString().slice(0, 10);
export function perkCheck(used, perk, now) {
  const p = PERKS[perk]; if (!p) return { ok: false, error: 'unknown_perk' };
  const day = phxDay(now), n = used && used.day === day ? (used.n | 0) : 0;
  if (n >= p.perDay) return { ok: false, error: 'daily_limit', day };
  return { ok: true, day, next: { day, n: n + 1 }, flair: p.flair, remaining: p.perDay - n - 1 };
}
