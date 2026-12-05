// Ground telegraphs for big foes (foe-ai.mjs): a red ring where the Thornmother's pounce will land and a red cone in front
// of her bite, both filling up over the wind-up so the hero can read and dodge them. Two meshes built once at vale entry and
// compiled then (no program links mid-fight), one transparent unlit material each, no lights. Kill switch: ?foeai=0.
import * as THREE from 'three';
import { FOEAI } from './foe-ai.mjs';

export function createFoeFx({ scene, heightAt, compile }) {
  if (!FOEAI) return null;
  const grp = new THREE.Group(); grp.name = 'foe-fx'; scene.add(grp);
  const mat = () => new THREE.MeshBasicMaterial({ color: 0xff3a1a, transparent: true, opacity: 0, depthWrite: false, toneMapped: false, side: THREE.DoubleSide });
  const ring = new THREE.Mesh(new THREE.RingGeometry(.78, 1, 40).rotateX(-Math.PI / 2), mat()); ring.renderOrder = 3; ring.name = 'foe-ring';
  const disc = new THREE.Mesh(new THREE.CircleGeometry(1, 40).rotateX(-Math.PI / 2), mat()); disc.renderOrder = 3; disc.name = 'foe-disc';
  const cone = new THREE.Mesh(new THREE.CircleGeometry(1, 24, -Math.PI / 2 - .6, 1.2).rotateX(-Math.PI / 2), mat()); cone.renderOrder = 3; cone.name = 'foe-cone';
  grp.add(ring, disc, cone);
  try { if (compile) compile(grp); } catch (e) { }   // link the program now, while everything is visible
  for (const m of grp.children) m.visible = false;
  const live = [];   // { m, t, at, x, z, r, e, kind }
  const F = { grp };
  // e: the foe, atk: its ATK entry (wind/hit/reach/arc/n), wind: seconds until the hit
  F.telegraph = (e, atk, wind) => {
    if (!atk) return;
    if (atk.leap && e.leapTo) { const [x, z] = e.leapTo, r = atk.reach * .55; for (const m of [ring, disc]) { m.position.set(x, heightAt(x, z) + .1, z); m.scale.setScalar(r); m.visible = true; } live.push({ m: ring, fill: disc, t: 0, at: wind, r, kind: 'leap' }); return; }
    if (atk.n === 'bite' || atk.arc <= 1.6) { cone.position.set(e.x, heightAt(e.x, e.z) + .1, e.z); cone.rotation.y = e.yaw; cone.scale.setScalar(atk.reach); cone.visible = true; live.push({ m: cone, t: 0, at: wind, e, kind: 'cone' }); }
  };
  F.update = dt => {
    for (let i = live.length - 1; i >= 0; i--) { const L = live[i]; L.t += dt; const k = Math.min(1, L.t / Math.max(.05, L.at));
      if (L.kind === 'leap') { L.m.material.opacity = .55 + .3 * Math.sin(L.t * 24); L.fill.material.opacity = .12 + .3 * k; L.fill.scale.setScalar(L.r * Math.max(.05, k)); }
      else { L.m.material.opacity = .15 + .4 * k; if (L.e && L.e.alive) { L.m.position.x = L.e.x; L.m.position.z = L.e.z; L.m.rotation.y = L.e.yaw; } }
      if (L.t > L.at + .2 || (L.e && !L.e.alive)) { L.m.visible = false; if (L.fill) L.fill.visible = false; live.splice(i, 1); } }
  };
  F.active = () => live.map(L => L.kind);
  F.dispose = () => { scene.remove(grp); grp.traverse(o => { if (o.geometry) o.geometry.dispose(); if (o.material) o.material.dispose(); }); live.length = 0; };
  return F;
}
