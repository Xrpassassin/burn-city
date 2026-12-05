// Free talk with the Fernhollow townsfolk (Dec 5, 2026 polish): the live game asks the City's NPC chat endpoint, which answers
// with a strict in-world persona (server/vale-npc-chat.mjs, free model tier, same limits as City chat). Whenever no model answers
// (switched off, no key, daily cap, offline, error) the caller shows a scripted line instead (vale-banter.mjs).
// Kill switch: ?valeai=0 (no free-talk option at all). The standalone build replaces this file with an offline stub.
const OFF = (() => { try { return /[?&]valeai=0\b/.test(location.search); } catch (e) { return true; } })();
const EP = '/api/npcs/chat';
let status = null;
function guest() {
  try { let g = localStorage.getItem('bc_npc_guest'); if (!/^[A-Za-z0-9_-]{8,40}$/.test(g || '')) { const a = new Uint8Array(12); crypto.getRandomValues(a); g = 'g' + [...a].map(b => b.toString(36).padStart(2, '0')).join('').slice(0, 20); localStorage.setItem('bc_npc_guest', g); } return g; } catch (e) { return undefined; }
}
export const ValeAI = {
  off: OFF,
  // true when a model is behind the endpoint right now (checked once per page; a later failure just falls back per reply)
  available() { if (OFF) return Promise.resolve(false); return status || (status = fetch(EP + '/status', { cache: 'no-store' }).then(r => r.ok ? r.json() : null).then(j => !!(j && j.enabled && j.ai)).catch(() => false)); },
  // { reply, ai } ; reply null = use a scripted line
  async ask(npc, text, history, ctx) {
    if (OFF) return { reply: null, ai: false };
    try {
      const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), 14000);
      const r = await fetch(EP, { method: 'POST', headers: { 'content-type': 'application/json' }, signal: ctl.signal, body: JSON.stringify({ npcId: 'vale:' + npc, text: String(text).slice(0, 280), history: (history || []).slice(-6), guest: guest(), ctx }) });
      clearTimeout(t); const j = await r.json().catch(() => null);
      return { reply: j && j.ai && typeof j.reply === 'string' ? j.reply : null, ai: !!(j && j.ai), reason: j && j.reason };
    } catch (e) { return { reply: null, ai: false, reason: 'offline' }; }
  },
};
