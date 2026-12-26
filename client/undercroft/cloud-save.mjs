// Wallet cloud save for the Undercroft RPG (Dec 7, 2026, hark/progress-sync; Derrik asked).
// game.js imports this BEFORE it reads its save: the top-level await below pulls the signed-in wallet's cloud copy
// (≤ 2.5 s, then the game starts with whatever is local) so a newer save from another device is in localStorage when
// R.load() runs. attachCloud(persist) then pushes changes (debounced) and on pagehide after the game's own persist().
// Inert with no bcToken (guests), with ?sync=0: nothing is imported then. The standalone build ships a stub (standalone/dawnmere/patches.mjs).
let sync = null;
const signedIn = (() => { try { return !!localStorage.getItem('bcToken'); } catch (e) { return false; } })();
if (signedIn && !/[?&]sync=0\b/.test(location.search)) {
  try {
    sync = await import('../js/progress-sync.mjs');
    try { await import('../js/bc-session.js'); window.BCSession?.look?.(); } catch (e) { }   // drop a legacy / closed-browser token first
    await Promise.race([sync.pullAll(['rpg']), new Promise(r => setTimeout(r, 2500))]);
  } catch (e) { sync = null; }
}
export function attachCloud(persist) { try { return sync ? sync.attach(['rpg'], { flush: persist }) : null; } catch (e) { return null; } }
