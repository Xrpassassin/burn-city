import { createFolkMotion } from './folk-motion.mjs';
import { folkClip, isFolkLocomotion } from './folk-gait.mjs';
import { BASIC_MODEL, freeHumanLook } from './wardrobe-catalog.mjs';

// The same skinned rig and clips as Vael Ithren. Host experiences retain their own physics and input.
// look (optional, NPCs): { sex, skin, hair, hairCol, armor } overrides on top of the model's free look, e.g. a robed
// scribe ({ armor: 'scribes_mantle' }) or a grey-haired surveyor; players never pass it.
export function mountFolkAvatar(root, { model = BASIC_MODEL, height = 2, yaw = 0, offset = [0, 0, 0], seated = false, fallback, look = null, onReady } = {}) {
  const base = freeHumanLook(model) ?? {}, { race = model } = base, sex = look?.sex ?? base.sex ?? 'm', skin = look?.skin ?? base.skin ?? 0;
  let hero, motion, disposed = false, visible = true, previousGait = 'Idle';
  fallback?.(false, 'loading');
  import('../undercroft/hero.js').then(async ({ Hero, loadFolk }) => {
    const assets = await loadFolk([sex]);
    if (disposed) return;
    hero = new Hero(assets, { race, sex, skin, armor: 'leather_cuirass', ...(look ? { hair: look.hair, hairCol: look.hairCol, armor: look.armor || 'leather_cuirass' } : {}) });
    motion = createFolkMotion(hero);
    hero.root.name = 'folk-avatar';
    hero.root.position.fromArray(offset);
    hero.root.scale.setScalar(height / 2);
    hero.root.rotation.y = yaw + Math.PI; // RPG rig faces +Z, City mounts face -Z.
    hero.root.visible = visible;
    hero.blob.visible = false;
    root.add(hero.root);
    hero.play(seated ? '2H_Melee_Idle' : 'Idle');
    onReady?.(hero);
  }).catch(() => { if (!disposed) fallback?.(visible, 'missing'); });
  return {
    get ready() { return Boolean(hero); },
    get hero() { return hero; },
    poseWeb(anchor, hand, out, dt) {
      return Boolean(visible && motion?.grip(anchor, hand, out, dt));
    },
    setVisible(show) {
      visible = Boolean(show);
      if (hero) hero.root.visible = visible;
    },
    setSeated(on) { seated = Boolean(on); },
    update(dt, state, speed, { verticalSpeed = 0 } = {}) {
      if (!hero || !visible) return;
      const step = Number.isFinite(dt) ? Math.max(0, Math.min(.1, dt)) : 0;
      const [clip, strideSpeed] = folkClip(state, speed, seated, previousGait);
      previousGait = !seated && isFolkLocomotion(state) ? clip : 'Idle';
      motion.restore();
      hero.play(clip, { speed: strideSpeed && Number.isFinite(speed) ?
        Math.max(.65, Math.min(2.4, speed / strideSpeed)) : 1 });
      hero.update(step);
      motion.body(state, step, verticalSpeed);
    },
    dispose() {
      disposed = true;
      if (hero) { root.remove(hero.root); hero.dispose(); hero = null; }
    }
  };
}
