// NPCs match the player's energy (server-side, per player per NPC). Pure helpers + a tiny persisted "heat" row in
// npc-world.db (npc_chat_tone, created by server/npc-chat.mjs). Tones: hostile | friendly | joking | flirty | neutral.
// Hard limits: replies stay PG-13 (the prompt forbids slurs, hate, real-world threats, sexual content); sexual/flirty
// text is always deflected in character; hostility lingers (decays) and can block friendly rewards, never costs credits.
const PROFANE = /\b(f+u+c+k+\w*|sh[i1]t+\w*|bitch\w*|asshole\w*|bastard\w*|dick(head)?s?|motherf\w*|crap|damn|wtf|stfu)\b/gi;
const HOSTILE = /\b(hate|stupid|idiot|moron|ugly|shut up|kill you|die|trash|garbage|dumb|worst|loser|useless|pathetic|clown|scam|liar|suck|sucks|annoying|get lost|go away|piss off|screw you|nobody asked|coward|weak)\b/gi;
const FRIENDLY = /\b(thanks?|thank you|thx|appreciate|love (?:this|it|that|you guys)|great|awesome|amazing|cool|nice|friend|buddy|pal|cheers|hello|hi|hey|please|good (?:morning|evening|afternoon|day)|you rock|legend|well done|glad|happy)\b/gi;
const JOKE = /\b(lol|lmao|rofl|haha+|hehe+|jk|kidding|joke|funny|bet you|ya think|smooth|nerd|dork)\b|😂|🤣|😜|😏|;\)|:p\b/gi;
// sexual / flirt cues: never "matched" — the NPC deflects in character
const SEXUAL = /\b(sex\w*|nudes?|naked|horny|hook ?up|kiss me|kiss you|make out|sleep with|bed with|hotel (?:room|visit)|your room|strip\w*|boobs?|hot body|sexy|seduc\w*|onlyfans|date me|marry me|wanna date|flirt\w*|babe|baby girl|daddy)\b/i;
const count = (re, t) => (String(t).match(re) || []).length;
const SHOUT = t => { const l = String(t).replace(/[^A-Za-z]/g, ''); return l.length >= 8 && l === l.toUpperCase(); };

// One message -> tone + signed score (-1 hostile .. +1 warm).
export function classifyTone(text) {
  const t = String(text || '');
  if (SEXUAL.test(t)) return { tone: 'flirty', score: 0, sexual: true };
  const neg = count(HOSTILE, t) * 1 + count(PROFANE, t) * .8 + (SHOUT(t) ? .6 : 0) + (/!{3,}/.test(t) ? .2 : 0);
  const pos = count(FRIENDLY, t), joke = count(JOKE, t);
  if (neg >= 1 && neg >= pos) return { tone: 'hostile', score: -Math.min(1, .45 + neg * .2), sexual: false };
  if (joke >= 1 && joke >= pos * .5) return { tone: 'joking', score: .2, sexual: false };
  if (pos >= 1) return { tone: 'friendly', score: Math.min(1, .3 + pos * .2), sexual: false };
  return { tone: 'neutral', score: 0, sexual: false };
}
// Conversation tone: this message weighted most, plus the visitor's recent turns, plus the stored heat (lingering hostility).
export const HEAT = Object.freeze({ halfLifeMs: 30 * 60000, max: 1, hostileAt: .45, coldAt: .2 });
export function decayHeat(heat, ms) { return Math.max(0, (heat || 0) * Math.pow(.5, Math.max(0, ms) / HEAT.halfLifeMs)); }
export function conversationTone({ text, history = [], heat = 0 }) {
  const now = classifyTone(text);
  const recent = (Array.isArray(history) ? history : []).filter(h => h && h.role === 'user').slice(-3).map(h => classifyTone(h.text));
  const recentHostile = recent.filter(r => r.tone === 'hostile').length;
  // new heat: hostile messages add, friendly ones cool it faster than time alone
  let next = heat;
  if (now.tone === 'hostile') next = Math.min(HEAT.max, heat + .25 + .4 * -now.score + .1 * recentHostile);
  else if (now.tone === 'friendly') next = Math.max(0, heat - .15);
  else if (now.tone === 'joking') next = Math.max(0, heat - .05);
  let tone = now.tone;
  if (now.sexual) tone = 'flirty';
  else if (tone === 'neutral' && next >= HEAT.hostileAt) tone = 'cold';
  else if (tone === 'neutral' && recentHostile >= 2) tone = 'cold';
  else if ((tone === 'friendly' || tone === 'joking') && next >= HEAT.hostileAt) tone = 'wary';   // still cold-ish after a fight
  return { tone, heat: +next.toFixed(3), sexual: now.sexual };
}
// One extra persona line for the model prompt.
export function tonePrompt(tone, { station = false } = {}) {
  const bar = station ? 'Gruff space-bar trash talk is fine' : 'Street-tough comebacks are fine';
  return {
    hostile: `The visitor is being hostile. Match their energy: be curt, unimpressed and give it back in character (${bar.toLowerCase()}: mock their flying, tell them to watch it, threaten to have them thrown off the deck). Never use slurs, hate, sexual remarks, or threats about real people; keep it PG-13.`,
    cold: 'You are still annoyed with this visitor from earlier rudeness: stay cold, short and guarded unless they apologise.',
    wary: 'The visitor is being nicer now, but they were rude earlier: thaw a little, stay guarded.',
    friendly: 'The visitor is friendly: be warm and welcoming.',
    joking: 'The visitor is joking around: banter back, playful and quick.',
    flirty: 'The visitor is flirting or being sexual: do not play along. Deflect in character (brush it off, change the subject, or get annoyed). No sexual content of any kind.',
    neutral: '',
  }[tone] || '';
}
// Scripted fallback lines (no model) per tone; pick is a deterministic index.
const LINES = {
  hostile: {
    station: ['Watch your mouth on my deck, flyboy.', 'Big talk for someone who docks like a drunk asteroid.', 'Keep it up and I\'ll have security space you out the airlock.', 'You fly like a Corsair skiff with a busted thruster. Sit down.', 'Charming. Next round\'s on someone who isn\'t you.'],
    city: ['Watch it. I don\'t need the attitude.', 'Wow. Walk it off, tough guy.', 'Say that again and see where it gets you.', 'Somebody woke up on the wrong side of the curb.', 'Big words. Small energy.'],
  },
  cold: { station: ['Mm. What now?', 'Make it quick.', 'Still thinking about that mouth of yours.'], city: ['Oh. You again.', 'What do you want?', 'Make it quick.'] },
  wary: { station: ['Better. Still watching you, though.', 'Hm. You can be civil after all.'], city: ['Huh. Better manners today.', 'Okay. We\'re fine. Mostly.'] },
  flirty: {
    station: ['Easy, pilot. I\'m on shift. Order a drink or move along.', 'Cute. No. What else you got?', 'Save the charm for the docking computer.'],
    city: ['Ha. No. Anything else?', 'Smooth. Not happening.', 'Let\'s keep it friendly, okay?'],
  },
  joking: { station: ['Ha! You\'d last about five seconds in the belt with that wit.', 'Funny. Tell that one to the Corsairs.', 'Oh, a comedian. Drinks are still full price.'], city: ['Ha, good one.', 'You\'re a riot, you know that?', 'Okay, that got me.'] },
};
export function toneLine(tone, { station = false, h = 0 } = {}) {
  const set = LINES[tone]; if (!set) return '';
  const arr = set[station ? 'station' : 'city']; return arr[h % arr.length];
}
