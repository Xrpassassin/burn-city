'use strict';
// Whole-city fight geometry. Built once per ecosystem snapshot from the shared
// placement module. Client messages never supply boxes; they only report layoutV.
const fs = require('fs');
const path = require('path');
const { buildFightLayout, publicLayout, isMapped, segmentBlocked, layoutVersion } = require('../client/js/city-layout-core.mjs');
const {canonicalMartForLayout}=require('../client/js/city-aion-mart-core.mjs');
const { shopOccludes, makeWalkInShop } = require('../client/js/walk-in-shop-core.mjs');

let source = () => null;
let cache = null;

function useEco(read) { source = read; cache = null; }

function loadDataJs() {
  const file = path.join(__dirname, '..', 'client', 'data.js');
  const text = fs.readFileSync(file, 'utf8');
  return JSON.parse(text.slice(text.indexOf('{'), text.lastIndexOf('}') + 1));
}

function readEco() {
  try {
    const live = source();
    if (live && Array.isArray(live.nodes) && live.nodes.length) return live;
  } catch { /* fall through to the committed city snapshot */ }
  return loadDataJs();
}

const HOLD_MS = 180000;

function shapeOf(eco) {
  const names = (eco.nodes || []).map(n => n && n.name).filter(Boolean).sort().join('\n');
  const pairs = (eco.pools || []).map(p => (p && p.a && p.b) ? p.a + '>' + p.b : '').filter(Boolean).sort().join('\n');
  return names + '\n' + pairs;
}

function ensure() {
  const eco = readEco();
  const key = layoutVersion(eco.nodes, eco.pools);
  const shape = shapeOf(eco);
  // A new district publishes immediately. Quote movement that only crosses a
  // bucket waits, so a fight is not cancelled by the next market tick.
  const due = !cache || cache.shape !== shape || (cache.key !== key && Date.now() - cache.at >= HOLD_MS);
  if (due) {
    const full = buildFightLayout(eco);
    cache = { key: full.v, shape, at: Date.now(), full, view: publicLayout(full) };
  }
  return cache;
}

function layout() { return ensure().view; }
// Read-only, server-owned cache per actual layout. No client location input.
function aionMartLocation(scene) {
  if(scene!=='xrpl')return null;
  const current=ensure();
  if(!Object.hasOwn(current,'aionMart'))current.aionMart=canonicalMartForLayout(current.full,scene);
  return current.aionMart;
}
function mapped(p) { return isMapped(ensure().full, p); }

function cityBlocked(a, b) {
  const full = ensure().full;
  if (segmentBlocked(full.index, a, b)) return true;
  return (full.shops || []).some(spec => {
    const shop = makeWalkInShop({ x: spec.x, y: spec.y || 0, z: spec.z }, spec.yaw || 0);
    const from = { x: a.x, y: (a.y || 0) + 1, z: a.z };
    const to = { x: b.x, y: (b.y || 0) + 1, z: b.z };
    return shopOccludes(shop, from, to);
  });
}

module.exports = { useEco, layout, mapped, cityBlocked, ensure, aionMartLocation };
