import * as THREE from 'three';

// Private, non-colliding story dressing on the existing Burn Station hangar deck.
// No second scene, lights, network updates, or asset downloads.
export function mountShipment({ parent, layer, floorY, recipient, animate }) {
  const root = new THREE.Group();
  root.name = 'final-shipment';
  root.position.set(-7, floorY + .035, 5.8);
  const unit = new THREE.BoxGeometry(1, 1, 1);
  const palette = Object.fromEntries(Object.entries({
    steel: 0x364959, hatch: 0x798e99, blue: 0x74d8ff, amber: 0xffba68,
    green: 0xa7ffd7, dim: 0x523b38, dark: 0x101922, white: 0xf8f2d3,
  }).map(([key, color]) => [key, new THREE.MeshBasicMaterial({ color })]));
  const box = (parent, name, color, scale, position) => {
    const mesh = new THREE.Mesh(unit, palette[color]);
    mesh.name = name;
    mesh.scale.set(...scale);
    mesh.position.set(...position);
    parent.add(mesh);
    return mesh;
  };
  const gate = (name, x, accent) => {
    const g = new THREE.Group(); g.name = name; g.position.x = x; root.add(g);
    box(g, 'pad', 'dark', [1.88, .07, 1.36], [0, .035, -.4]);
    for (const sign of [-1, 1]) box(g, 'jamb', 'steel', [.18, 2.22, .36], [sign * .9, 1.11, 0]);
    box(g, 'header', 'steel', [1.98, .25, .36], [0, 2.18, 0]);
    const marker = box(g, 'status', accent, [1.56, .075, .08], [0, 2.18, -.2]);
    const door = box(g, 'hatch', 'hatch', [1.65, 1.95, .16], [0, 1.03, 0]);
    box(g, 'threshold', accent, [1.6, .025, .075], [0, .09, -1.03]);
    return { door, marker };
  };
  // The player arrives facing +Z, so world +X is on their left.
  const clinic = gate('clinic-hatch', 1.9, 'blue');
  const shuttle = gate('cold-route-airlock', -1.9, 'amber');
  const cargo = new THREE.Group(); cargo.name = 'medicine-crate'; root.add(cargo);
  box(cargo, 'case', 'steel', [.72, .48, .54], [0, .26, 0]);
  for (const x of [-.23, .23]) box(cargo, 'strap', 'dark', [.075, .5, .56], [x, .26, 0]);
  box(cargo, 'med-horizontal', 'white', [.19, .055, .02], [0, .26, -.28]);
  box(cargo, 'med-vertical', 'white', [.055, .19, .02], [0, .26, -.28]);
  root.traverse(o => o.layers.set(layer));
  parent.add(root);
  let frame = 0;
  function pose(t) {
    const open = Math.min(1, t * 2), travel = Math.max(0, (t - .38) / .62);
    const chosen = recipient === 'medic' ? clinic : shuttle;
    chosen.door.position.y = 1.03 + open * 1.92;
    cargo.position.set((recipient === 'medic' ? 1.9 : -1.9) * travel, 0, -2.35 + 2.68 * travel);
    if (t >= 1) {
      chosen.marker.material = palette.green;
      (recipient === 'medic' ? shuttle : clinic).marker.material = palette.dim;
      cargo.visible = false;
    }
  }
  cargo.position.z = -2.35;
  if (recipient && animate) {
    const start = performance.now();
    function tick(now) {
      const t = Math.min(1, (now - start) / 2300);
      pose(t);
      if (t < 1) frame = requestAnimationFrame(tick);
    }
    frame = requestAnimationFrame(tick);
  } else if (recipient) pose(1);
  return () => {
    cancelAnimationFrame(frame);
    root.removeFromParent();
    unit.dispose();
    Object.values(palette).forEach(mat => mat.dispose());
  };
}
