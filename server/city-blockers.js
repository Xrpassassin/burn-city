'use strict';
// Whole-city fight geometry. Built once per ecosystem snapshot from the shared
// placement module. Client messages never supply boxes; they only report layoutV.
const fs = require('fs');
const path = require('path');
const { buildFightLayout, publicLayout, isMapped, segmentBlocked, layoutVersion } = require('../client/js/city-layout-core.mjs');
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

function ensure() {
  const eco = readEco();
  const key = layoutVersion(eco.nodes, eco.pools);
  if (!cache || cache.key !== key) {
    const full = buildFightLayout(eco);
    cache = { key, full, view: publicLayout(full) };
  }
  return cache;
}

function layout() { return ensure().view; }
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

module.exports = { useEco, layout, mapped, cityBlocked, ensure };
