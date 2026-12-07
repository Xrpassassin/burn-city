// Held-input bookkeeping for flight controls (pure).
// Each pointer id / key is tracked on its own, so several fingers or keys can hold different controls at once and
// lift in any order; an action stays "held" while ANY source still holds it.
export function createHeld() {
  const ptr = new Map(), keys = new Set();
  return {
    press(id, action) { ptr.set(id, action); },
    lift(id) { ptr.delete(id); },
    liftAllPointers() { for (const k of [...ptr.keys()]) if (typeof k !== 'string' || !k.startsWith('k:')) ptr.delete(k); },
    key(code, down) { if (down) keys.add(code); else keys.delete(code); },
    keyDown: code => keys.has(code),
    has: action => [...ptr.values()].includes(action),
    clear() { ptr.clear(); keys.clear(); },
    list: () => ({ pointers: [...ptr.entries()].map(([k, v]) => [String(k), v]), keys: [...keys] }),
    get size() { return ptr.size + keys.size; },
  };
}
// A hold button driven by pointer ids (FIRE in Space War): on while any pointer that pressed it is still down.
export function createHoldSet() {
  const ids = new Set();
  return { down(id) { ids.add(id); return ids.size === 1; }, up(id) { const had = ids.delete(id); return had && ids.size === 0; }, clear() { const was = ids.size > 0; ids.clear(); return was; }, get on() { return ids.size > 0; }, get size() { return ids.size; } };
}
