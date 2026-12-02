import { BASIC_MODEL } from './wardrobe-catalog.mjs';

// The same skinned rig and clips as Vael Ithren. Host experiences retain their own physics and input.
export function mountFolkAvatar(root, { model = BASIC_MODEL, height = 2, yaw = 0, offset = [0, 0, 0], seated = false, fallback } = {}) {
  let hero, disposed = false, visible = true;
  fallback?.(false, 'loading');
  import('../undercroft/hero.js').then(async ({ Hero, loadFolk }) => {
    const assets = await loadFolk(['m']);
    if (disposed) return;
    hero = new Hero(assets, { race: model, sex: 'm', armor: 'leather_cuirass' });
    hero.root.position.fromArray(offset);
    hero.root.scale.setScalar(height / 2);
    hero.root.rotation.y = yaw + Math.PI; // RPG rig faces +Z, City mounts face -Z.
    hero.root.visible = visible;
    hero.blob.visible = false;
    root.add(hero.root);
    hero.play(seated ? '2H_Melee_Idle' : 'Idle');
  }).catch(() => { if (!disposed) fallback?.(visible, 'missing'); });
  return {
    setVisible(show) {
      visible = Boolean(show);
      if (hero) hero.root.visible = visible;
    },
    setSeated(on) { seated = Boolean(on); },
    update(dt, state, speed) {
      if (!hero || !visible) return;
      const clip = seated ? '2H_Melee_Idle' : state === 'Run' || state === 'Sprint' ? 'Running_A' :
        state === 'Walk' ? 'Walking_A' : 'Idle';
      const strideSpeed = clip === 'Walking_A' ? 1.8 : 4.4;
      hero.play(clip, { speed: clip !== 'Idle' && Number.isFinite(speed) ?
        Math.max(.65, Math.min(2.4, speed / strideSpeed)) : 1 });
      hero.update(Math.max(0, Math.min(.1, dt || 0)));
    },
    dispose() {
      disposed = true;
      if (hero) { root.remove(hero.root); hero.dispose(); hero = null; }
    }
  };
}
