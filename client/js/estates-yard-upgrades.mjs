// Pure movable exterior yard-upgrade helper shared by server validation and 3D rendering.
// Never grants purchase or edit authority: callers must supply server-verified unlockedItemIds.
import { yardHasCell } from './estates-yard-grid.mjs';
import { estateUpgradeExteriorParts } from './estates-tycoon-architecture.mjs';

export const MOVABLE_YARD_UPGRADE_IDS = Object.freeze([
  'flower-garden',
  'custom-sign',
  'fire-pit',
  'garden-pond',
  'bunker-arcade',
  'roof-garden',
]);

const MOVABLE_SET = new Set(MOVABLE_YARD_UPGRADE_IDS);
const PITCHED_ROOF_TIERS = new Set(['trailer', 'starter', 'family']);

const UPGRADE_LABELS = Object.freeze({
  'flower-garden': 'Flower garden',
  'custom-sign': 'Custom sign',
  'fire-pit': 'Fire pit',
  'garden-pond': 'Garden pond',
  'bunker-arcade': 'Bunker arcade',
  'roof-garden': 'Garden terrace',
});

export function isMovableYardUpgrade(lot, itemId) {
  if (!lot || typeof itemId !== 'string' || !MOVABLE_SET.has(itemId)) return false;
  // On flat-roof tiers (apartment, mansion) the roof garden sits on the roof slab, not the yard.
  if (itemId === 'roof-garden') return PITCHED_ROOF_TIERS.has(lot.tier);
  return true;
}

export function upgradePropId(itemId) {
  return 'upg-' + itemId;
}

export function itemIdFromUpgradePropId(id) {
  if (typeof id !== 'string' || !id.startsWith('upg-')) return null;
  const itemId = id.slice(4);
  return MOVABLE_SET.has(itemId) ? itemId : null;
}

export function upgradeRotatedSize(w, d, rotation) {
  if (![0, 90, 180, 270].includes(rotation)) return null;
  return rotation % 180 === 0 ? [w, d] : [d, w];
}

export function upgradeFootprintFor(lot, yard, itemId) {
  if (!isMovableYardUpgrade(lot, itemId) || !yard?.origin) return null;
  const parts = estateUpgradeExteriorParts(lot, [itemId]).filter(p => p.placement === 'yard');
  if (!parts.length) return null;
  let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
  for (const p of parts) {
    minX = Math.min(minX, p.x - p.w / 2);
    maxX = Math.max(maxX, p.x + p.w / 2);
    minZ = Math.min(minZ, p.z - p.d / 2);
    maxZ = Math.max(maxZ, p.z + p.d / 2);
  }
  const cx = (minX + maxX) / 2;
  const cz = (minZ + maxZ) / 2;
  // Cap integer grid footprint reasonably so movable upgrades fit cleanly into unlocked yards.
  const w = Math.max(1, Math.min(6, Math.round(maxX - minX)));
  const d = Math.max(1, Math.min(6, Math.round(maxZ - minZ)));
  const defaultX = Math.round(lot.position.x + cx - yard.origin.x - w / 2);
  const defaultZ = Math.round(lot.position.z + cz - yard.origin.z - d / 2);
  return {
    id: upgradePropId(itemId),
    itemId,
    label: UPGRADE_LABELS[itemId] || itemId,
    w,
    d,
    rawW: +(maxX - minX).toFixed(3),
    rawD: +(maxZ - minZ).toFixed(3),
    defaultCx: +cx.toFixed(4),
    defaultCz: +cz.toFixed(4),
    defaultX,
    defaultZ,
    x: defaultX,
    z: defaultZ,
    rotation: 0,
    isUpgrade: true,
  };
}

export function defaultUpgradePropsFor(lot, yard, unlockedItemIds = []) {
  if (!lot || !yard?.origin || !Array.isArray(unlockedItemIds)) return [];
  const seen = new Set();
  const out = [];
  for (const itemId of unlockedItemIds) {
    if (seen.has(itemId) || !isMovableYardUpgrade(lot, itemId)) continue;
    seen.add(itemId);
    const info = upgradeFootprintFor(lot, yard, itemId);
    if (info) out.push(info);
  }
  out.sort((a, b) => a.itemId.localeCompare(b.itemId));
  return out;
}

function insideLotOutsideHouse(lot, yard, info, x, z, rotation) {
  const size = upgradeRotatedSize(info.w, info.d, rotation);
  if (!size) return false;
  const [rw, rd] = size;
  const plot = lot.dimensions ?? { width: 20, depth: 18 };
  const f = lot.buildingFootprint;
  if (!f) return false;
  const rawSize = rotation % 180 === 0 ? [info.rawW, info.rawD] : [info.rawD, info.rawW];
  const halfW = Math.max(rw, rawSize[0]) / 2;
  const halfD = Math.max(rd, rawSize[1]) / 2;
  const cx = yard.origin.x + x + rw / 2 - lot.position.x;
  const cz = yard.origin.z + z + rd / 2 - lot.position.z;
  // Must stay entirely inside the lot boundary (never touching roads or neighboring lots).
  if (Math.abs(cx) + halfW > plot.width / 2 + 0.05) return false;
  if (Math.abs(cz) + halfD > plot.depth / 2 + 0.05) return false;
  // Must not overlap the house building footprint.
  const hitX = Math.abs(cx) < f.width / 2 + halfW - 0.02;
  const hitZ = Math.abs(cz) < f.depth / 2 + halfD - 0.02;
  if (hitX && hitZ) return false;
  return true;
}

function cellsFor(x, z, rw, rd) {
  const out = [];
  for (let dx = 0; dx < rw; dx++) {
    for (let dz = 0; dz < rd; dz++) {
      out.push((x + dx) + ':' + (z + dz));
    }
  }
  return out;
}

function placedCellsSet(placed) {
  const set = new Set();
  if (!Array.isArray(placed)) return set;
  // Footprints mirror estates-yard-assets.mjs without creating circular deps.
  const dims = {
    block: [1, 1], brick: [1, 1], ramp: [1, 1], crate: [1, 1],
    hedge: [2, 1], planter: [1, 1], bench: [2, 1], fence: [2, 1],
    path: [1, 1], 'garden-table': [2, 2],
  };
  for (const p of placed) {
    const base = dims[p?.kind];
    if (!base || !Number.isSafeInteger(p.x) || !Number.isSafeInteger(p.z) || ![0, 90, 180, 270].includes(p.rotation)) continue;
    const [w, d] = p.rotation % 180 === 0 ? base : [base[1], base[0]];
    for (const k of cellsFor(p.x, p.z, w, d)) set.add(k);
  }
  return set;
}

export function resolveUpgradeMoves({ lot, yard, level, unlockedItemIds = [], upgradeMoves = [], placed = [] }) {
  if (!Array.isArray(upgradeMoves) || upgradeMoves.length > MOVABLE_YARD_UPGRADE_IDS.length) {
    return { ok: false, error: 'invalid_upgrade_moves' };
  }
  const defaults = defaultUpgradePropsFor(lot, yard, unlockedItemIds);
  const byId = new Map(defaults.map(d => [d.id, d]));
  const moveMap = new Map();
  for (const m of upgradeMoves) {
    if (!m || typeof m !== 'object' || typeof m.id !== 'string' || !byId.has(m.id) || moveMap.has(m.id)) {
      return { ok: false, error: 'invalid_upgrade_move' };
    }
    if (!Number.isSafeInteger(m.x) || !Number.isSafeInteger(m.z) || ![0, 90, 180, 270].includes(m.rotation)) {
      return { ok: false, error: 'invalid_upgrade_move' };
    }
    const def = byId.get(m.id);
    // Keep only actual changes from the default reserved anchor & rotation.
    if (m.x === def.defaultX && m.z === def.defaultZ && m.rotation === 0) continue;
    moveMap.set(m.id, { id: m.id, x: m.x, z: m.z, rotation: m.rotation });
  }

  const placedOccupied = placedCellsSet(placed);
  const occupied = new Set();
  const movedBoxes = [];
  const resolved = [];
  const canonicalMoves = [];

  for (const def of defaults) {
    const move = moveMap.get(def.id);
    const x = move ? move.x : def.defaultX;
    const z = move ? move.z : def.defaultZ;
    const rotation = move ? move.rotation : 0;
    const size = upgradeRotatedSize(def.w, def.d, rotation);
    if (!size) return { ok: false, error: 'invalid_upgrade_move' };
    const [rw, rd] = size;

    if (move) {
      const sameAnchor = x === def.defaultX && z === def.defaultZ;
      if (!sameAnchor) {
        // Moved upgrades must occupy exclusively unlocked verified yard cells (guarantees disjoint lot boundary, house, road, neighbor clearance).
        for (let dx = 0; dx < rw; dx++) {
          for (let dz = 0; dz < rd; dz++) {
            if (!yardHasCell(yard, x + dx, z + dz, level)) {
              return { ok: false, error: 'upgrade_out_of_bounds' };
            }
          }
        }
      } else if (!insideLotOutsideHouse(lot, yard, def, x, z, rotation)) {
        // Rotating in place on the default reserved anchor must stay inside the plot and clear of the house.
        return { ok: false, error: 'upgrade_collision' };
      }
      const myCells = cellsFor(x, z, rw, rd);
      if (myCells.some(k => placedOccupied.has(k) || occupied.has(k))) {
        return { ok: false, error: 'upgrade_collision' };
      }
      for (const k of myCells) occupied.add(k);
      // Also guard exact world-space overlap against all other upgrade boxes (moved or default).
      const cx = yard.origin.x + x + rw / 2 - lot.position.x;
      const cz = yard.origin.z + z + rd / 2 - lot.position.z;
      const rawSize = rotation % 180 === 0 ? [def.rawW, def.rawD] : [def.rawD, def.rawW];
      const hw = Math.max(rw, rawSize[0]) / 2 - 0.05;
      const hd = Math.max(rd, rawSize[1]) / 2 - 0.05;
      movedBoxes.push({ id: def.id, cx, cz, hw, hd });
      canonicalMoves.push({ id: def.id, x, z, rotation });
    } else {
      movedBoxes.push({ id: def.id, cx: def.defaultCx, cz: def.defaultCz, hw: def.rawW / 2 - 0.05, hd: def.rawD / 2 - 0.05 });
    }
    resolved.push({ ...def, x, z, rotation, moved: !!move });
  }

  // Pairwise world-space overlap check for any moved upgrade against every other upgrade on the lot.
  for (let i = 0; i < movedBoxes.length; i++) {
    const a = movedBoxes[i];
    if (!moveMap.has(a.id)) continue;
    for (let j = 0; j < movedBoxes.length; j++) {
      if (i === j) continue;
      const b = movedBoxes[j];
      if (Math.abs(a.cx - b.cx) < a.hw + b.hw && Math.abs(a.cz - b.cz) < a.hd + b.hd) {
        return { ok: false, error: 'upgrade_collision' };
      }
    }
  }

  canonicalMoves.sort((a, b) => a.id.localeCompare(b.id));
  return { ok: true, moves: canonicalMoves, resolved };
}

function buildMoveLookup(lot, yard, upgradeMoves) {
  if (!lot || !yard?.origin || !Array.isArray(upgradeMoves) || !upgradeMoves.length) return null;
  const map = new Map();
  for (const m of upgradeMoves) {
    const itemId = itemIdFromUpgradePropId(m?.id);
    if (!itemId || !isMovableYardUpgrade(lot, itemId)) continue;
    if (!Number.isSafeInteger(m.x) || !Number.isSafeInteger(m.z) || ![0, 90, 180, 270].includes(m.rotation)) continue;
    const def = upgradeFootprintFor(lot, yard, itemId);
    if (!def) continue;
    if (m.x === def.defaultX && m.z === def.defaultZ && m.rotation === 0) continue;
    const [rw, rd] = upgradeRotatedSize(def.w, def.d, m.rotation);
    const targetCx = yard.origin.x + m.x + rw / 2 - lot.position.x;
    const targetCz = yard.origin.z + m.z + rd / 2 - lot.position.z;
    const yaw = m.rotation * Math.PI / 180;
    map.set(itemId, { def, targetCx, targetCz, yaw, cos: Math.cos(yaw), sin: Math.sin(yaw) });
  }
  return map.size ? map : null;
}

function rotatePoint(dx, dz, cos, sin) {
  // Matches Three.js right-handed rotation around +Y by +yaw:
  // x' =  x*cos + z*sin
  // z' = -x*sin + z*cos
  return [dx * cos + dz * sin, -dx * sin + dz * cos];
}

export function transformUpgradeParts(parts, lot, yard, upgradeMoves) {
  const lookup = buildMoveLookup(lot, yard, upgradeMoves);
  if (!lookup) return parts;
  return parts.map(part => {
    if (part.placement !== 'yard') return part;
    const entry = lookup.get(part.id);
    if (!entry) return part;
    const [rx, rz] = rotatePoint(part.x - entry.def.defaultCx, part.z - entry.def.defaultCz, entry.cos, entry.sin);
    return { ...part, x: entry.targetCx + rx, z: entry.targetCz + rz, ry: entry.yaw };
  });
}

export function transformUpgradeModelSlots(slots, lot, yard, upgradeMoves) {
  const lookup = buildMoveLookup(lot, yard, upgradeMoves);
  if (!lookup) return slots;
  return slots.map(slot => {
    const entry = lookup.get(slot.id);
    if (!entry) return slot;
    const [rx, rz] = rotatePoint(slot.x - entry.def.defaultCx, slot.z - entry.def.defaultCz, entry.cos, entry.sin);
    return { ...slot, x: entry.targetCx + rx, z: entry.targetCz + rz, ry: (slot.ry || 0) + entry.yaw };
  });
}
