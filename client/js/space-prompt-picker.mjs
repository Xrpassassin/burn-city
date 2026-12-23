// Stable action selection while the ship is still moving; the owner rechecks range on activation.
export const promptId = p => p.action + ':' + p.id;
export function createSpacePromptPicker() {
  let items = [], active = null;
  const chosen = () => items.find(p => promptId(p) === active);
  const close = () => { active = null; };
  function update(next) {
    items = next;
    if (!items.length) close();
    // Do not silently substitute a different action when a selected target leaves range.
    if (active && !chosen()) close();
  }
  function activate(run) {
    if (!items.length) return false;
    if (!active && items.length > 1) { active = promptId(items[0]); return true; }
    const p = active ? chosen() : items[0];
    close();
    if (p) run(p);
    return !!p;
  }
  function step(delta) {
    if (!active || !items.length) return false;
    const i = items.findIndex(p => promptId(p) === active);
    active = promptId(items[(i + delta + items.length) % items.length]);
    return true;
  }
  function select(id, run) {
    const p = active && items.find(p => promptId(p) === id);
    if (!p) return false;
    close(); run(p); return true;
  }
  return { update, activate, step, select, close, get active() { return active; }, get items() { return items; } };
}
