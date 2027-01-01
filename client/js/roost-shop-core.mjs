// Roost shop / loadout state helpers (pure, no DOM). Used by the My flock panel
// (roost-flock.mjs), the 3D preview stage (roost-preview.mjs) and unit tests.
import { ROOST_FINISHES, ROOST_ACCESSORIES } from './chicken-arena-core.mjs';

export const BUY_TAB = 'buy';
export const PRACTICE_TAB = '';
export const SKU_FINISH = Object.freeze({ starter: 'natural', deluxe: 'midnight' });
export const SKU_PRICE = Object.freeze({ starter: '1 BLACK', deluxe: '5 BLACK' });
export const VISUAL_SKILLS = Object.freeze(['speed', 'swimming', 'flying', 'climbing']);
export const FINISH_SWATCH = Object.freeze({ natural: '#e9c68d', midnight: '#293048', ember: '#a9362d', copper: '#ad743f' });

const has = (obj, key) => typeof key === 'string' && Object.hasOwn(obj, key);
export const cleanFinish = f => has(ROOST_FINISHES, f) ? f : 'natural';
export const cleanFace = f => has(ROOST_ACCESSORIES.face, f) ? f : 'none';
export const cleanNeck = n => has(ROOST_ACCESSORIES.neck, n) ? n : 'none';
export const cleanSku = s => s === 'deluxe' ? 'deluxe' : 'starter';

// Midnight feathers are a Deluxe-only finish (server returns {status:'locked'} otherwise).
export function finishAllowed(finish, sku) {
  return has(ROOST_FINISHES, finish) && (finish !== 'midnight' || sku === 'deluxe');
}

export function finishChoices(sku) {
  return Object.entries(ROOST_FINISHES).map(([id, item]) => ({
    id, name: item.name, swatch: FINISH_SWATCH[id], locked: !finishAllowed(id, sku),
  }));
}

// Skill level 0..3 from combined XP (8 XP per level, 24 XP cap), matching trainingLevel.
export function skillLevel(xp) {
  const n = Number(xp);
  return Math.floor(Math.max(0, Math.min(24, Number.isFinite(n) ? n : 0)) / 8);
}

export function visualLevels(xp, pending) {
  const out = {};
  for (const key of VISUAL_SKILLS) {
    const base = skillLevel(xp?.[key]);
    const add = Math.max(0, Math.min(3, Math.floor(Number(pending?.[key]) || 0)));
    out[key] = Math.min(3, base + add);
  }
  return out;
}

// CoD-style loadout strip: Practice · Loadout 1..N · + Buy Chicken.
export function loadoutTabs(birds, selected, { buyMode = false } = {}) {
  const list = Array.isArray(birds) ? birds : [];
  const tabs = [{ id: PRACTICE_TAB, kind: 'practice', label: 'Practice', name: 'Free chicken', finish: 'natural', sku: '' }];
  list.forEach((b, i) => tabs.push({
    id: b.id, kind: 'owned', label: 'Loadout ' + (i + 1), name: b.name || 'Deckhand',
    finish: cleanFinish(b.finish), sku: cleanSku(b.sku),
  }));
  tabs.push({ id: BUY_TAB, kind: 'buy', label: '+ Buy Chicken', name: list.length ? 'Add to flock' : 'Get your first', finish: '', sku: '' });
  return tabs.map(t => ({ ...t, selected: t.kind === 'buy' ? !!buyMode : !buyMode && t.id === (selected || '') }));
}

// What the 3D stage should show.
// mode: 'buy' | 'owned' | 'practice'
export function previewLook({ mode = 'practice', bird = null, draft = null, buySku = 'starter', xp = null, pending = null, hover = null } = {}) {
  let look;
  if (mode === 'buy') {
    const sku = cleanSku(buySku);
    look = { mode, sku, name: sku === 'deluxe' ? 'Deluxe chicken' : 'Starter chicken', finish: SKU_FINISH[sku], face: 'none', neck: 'none', levels: visualLevels(null) };
  } else if (mode === 'owned' && bird) {
    const d = draft || {};
    look = {
      mode, sku: cleanSku(bird.sku), name: bird.name || 'Deckhand',
      finish: cleanFinish(d.finish ?? bird.finish), face: cleanFace(d.face ?? bird.face), neck: cleanNeck(d.neck ?? bird.neck),
      levels: visualLevels(xp ?? bird.skillXp, pending),
      look: birdCharacterLook(bird, d),
      birdLaser: birdLaser(bird, d),
    };
  } else {
    look = { mode: 'practice', sku: '', name: 'Practice chicken', finish: 'natural', face: 'none', neck: 'none', levels: visualLevels(xp) };
  }
  if (hover && typeof hover === 'object') {
    if (hover.finish && has(ROOST_FINISHES, hover.finish)) look.finish = hover.finish;
    if (hover.face) look.face = cleanFace(hover.face);
    if (hover.neck) look.neck = cleanNeck(hover.neck);
    if (hover.sku) { look.sku = cleanSku(hover.sku); look.finish = SKU_FINISH[look.sku]; look.name = look.sku === 'deluxe' ? 'Deluxe chicken' : 'Starter chicken'; }
  }
  look.previewing = !!hover;
  return look;
}

// Unsaved wardrobe edits for the selected owned bird (only changed, valid fields).
export function wardrobePatch(bird, draft) {
  if (!bird || !draft) return null;
  const patch = {};
  for (const [key, clean] of [['finish', cleanFinish], ['face', cleanFace], ['neck', cleanNeck]]) {
    if (draft[key] !== undefined && clean(draft[key]) !== clean(bird[key])) patch[key] = clean(draft[key]);
  }
  if (patch.finish && !finishAllowed(patch.finish, bird.sku)) delete patch.finish;
  for (const key of Object.keys(LOOK_FIELDS)) {
    if (draft[key] === undefined) continue;
    const next = cleanLookValue(key, draft[key]);
    if (next !== cleanLookValue(key, bird[key] ?? LOOK_FIELDS[key][2])) patch[key] = next;
  }
  if (draft.laser !== undefined && birdLaser(null, { laser: draft.laser }) !== birdLaser(bird)) patch.laser = birdLaser(null, { laser: draft.laser }) ? 1 : 0;
  return Object.keys(patch).length ? patch : null;
}

// Per-bird character look saved on roost_birds (t648u/t649u).
export const LOOK_FIELDS = Object.freeze({ look_alignment: [-100, 100, 0], look_temperament: [-100, 100, 0], look_fear: [-100, 100, 0], look_intensity: [0, 100, 60] });
export function cleanLookValue(key, value) {
  const spec = LOOK_FIELDS[key];
  if (!spec) return null;
  const n = Math.round(Number(value));
  if (!Number.isFinite(n)) return spec[2];
  return Math.max(spec[0], Math.min(spec[1], n));
}
export function birdCharacterLook(bird, draft = null) {
  const out = {};
  for (const key of Object.keys(LOOK_FIELDS)) {
    const v = draft && draft[key] !== undefined ? draft[key] : bird?.[key];
    out[key.slice(5)] = cleanLookValue(key, v ?? LOOK_FIELDS[key][2]);
  }
  return out;
}
export function birdLaser(bird, draft = null) {
  const v = draft && draft.laser !== undefined ? draft.laser : bird?.laser;
  return v === true || v === 1 || v === '1';
}

// Checkout step for the buy panel: 1 choose, 2 sign in Xaman, 3 confirmed.
export function buyStep({ order = null, justBought = false } = {}) {
  if (justBought) return 3;
  return order ? 2 : 1;
}

// Cyber tier from combined skill levels (0..12 across the four visual skills).
export function cyberTierForLevels(levels) {
  const total = VISUAL_SKILLS.reduce((sum, k) => sum + Math.max(0, Math.min(3, Math.floor(Number(levels?.[k]) || 0))), 0);
  return total >= 9 ? 3 : total >= 5 ? 2 : total >= 2 ? 1 : 0;
}

