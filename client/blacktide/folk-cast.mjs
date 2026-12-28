// Blacktide people on realistic bodies (Dec 28, 2026; Derrik: realistic human proportions everywhere). The Cinder Cove patrol,
// Mara Vale and the Salt Lantern cast were capsule-and-sphere figures; once the shared folk set loads (client/js/folk-crowd.mjs:
// Quaternius base characters + outfits + Universal Animation Library, CC0, the same bodies as the RPG and the City's Human look)
// each one stands on a folk body inside its existing group, and its primitive parts hide. If the folk files fail (or
// ?npcs=classic), the primitives simply stay. Blacktide's world is ~1.2x (the player mounts at height 2.2-2.4), so the cast
// is sized to match. Draws: ~4-6 per person (merged parts), far LOD + frustum culling from folk-crowd.
import { FOLK_CROWD, loadFolkCrowd, folkFigure, updateFolkLod } from '../js/folk-crowd.mjs';

export const BLACKTIDE_FOLK = FOLK_CROWD;
const live = [];
// group: the NPC's existing THREE.Group (primitives inside); look: { sex, skin 0..2, hair, hairCol, armor, outfit, outfitK }
// opts: { height (m), y (local feet height), yaw (local; folk bodies face +Z), clip (standing loop), walkRate (Walk_Loop timeScale:
// the clip covers ~.93 m/s at 2.05 m, so a slower patrol slows its steps instead of sliding its feet) }
export function folkCast(group, look, seed, { height = 2.05, y = 0, yaw = 0, clip = 'Idle_Loop', walkRate = 1 } = {}) {
  const handle = { fig: null, group, clip, walking: false,
    update(dt, walking = false) {
      const f = handle.fig; if (!f || !group.visible) return;
      if (walking !== handle.walking) { handle.walking = walking; f.play(walking ? 'Walk_Loop' : handle.clip, { fade: .25 }); if (walking && f.hero.actions.Walk_Loop) f.hero.actions.Walk_Loop.timeScale = walkRate; }
      f.update(dt);
    } };
  if (!BLACKTIDE_FOLK) return handle;
  loadFolkCrowd().then(kit => {
    if (!kit) return;
    const { outfit, outfitK, ...rest } = look;
    const fig = folkFigure(kit, { look: { race: 'human', ...rest }, outfit, outfitK }, seed, { height });
    if (!fig) return;
    fig.root.position.y = y; fig.root.rotation.y = yaw;
    fig.play(clip, { fade: 0 }); fig.update(0);
    const prim = group.children.slice();
    group.add(fig.root); for (const c of prim) c.visible = false;
    handle.fig = fig; live.push(handle);
  }).catch(e => console.warn('[blacktide] folk cast unavailable, keeping the old figures', e?.message || e));
  return handle;
}
// once per frame: far bodies beyond 22 m of the camera (world position)
export const updateCastLod = camPos => live.length ? updateFolkLod(live.map(h => h.fig), camPos, 22) : 0;
export const castStats = () => ({ folk: live.length, far: live.filter(h => h.fig?.lod?.far).length });
