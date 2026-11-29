#!/usr/bin/env node
// City citizens ?gait=classic kill switch: write <id>.classic.gltf (the current mesh/skin with the ORIGINAL Walk clip,
// as shipped before the Nov 29, 2026 human-motion work) and <id>.classic.far.{json,bin} (the original far-LOD walk).
// The originals come from git (BASE). Only fetched when a page is opened with ?gait=classic.
//   node scripts/city-citizens/make-classic.mjs [model-id ...]
import { readFileSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { CROWD, DIR } from './citizen-gltf.mjs';
const BASE = process.env.CITIZEN_BASE || 'e6b97ae9';
const git = f => execFileSync('git', ['show', BASE + ':client/assets/citizens/' + f], { cwd: DIR, maxBuffer: 1 << 26 });
for (const id of process.argv.slice(2).length ? process.argv.slice(2) : CROWD) {
  const orig = JSON.parse(git(id + '.gltf').toString()), cur = JSON.parse(readFileSync(DIR + id + '.gltf', 'utf8'));
  const ow = orig.animations.find(a => a.name === 'Walk'), out = structuredClone(cur), walk = out.animations.find(a => a.name === 'Walk');
  // drop the current walk buffer from the copy (it belongs to the new clip)
  const wb = out.buffers.findIndex(b => b.uri === id + '.walk.bin');
  if (wb >= 0) { const v0 = out.bufferViews.findIndex(v => v.buffer === wb), a0 = out.accessors.findIndex(a => out.bufferViews[a.bufferView]?.buffer === wb); out.bufferViews.splice(v0); out.accessors.splice(a0); out.buffers.splice(wb, 1); }
  const owb = orig.buffers.findIndex(b => b.uri === id + '.walk.bin');
  const accMap = new Map();
  if (owb >= 0) {   // the original walk lives in its own buffer: copy it as <id>.classic.walk.bin and remap its accessors
    const nb = out.buffers.length; out.buffers.push({ byteLength: orig.buffers[owb].byteLength, uri: id + '.classic.walk.bin' }); writeFileSync(DIR + id + '.classic.walk.bin', git(id + '.walk.bin'));
    const viewMap = new Map(); orig.bufferViews.forEach((v, i) => { if (v.buffer === owb) { viewMap.set(i, out.bufferViews.length); out.bufferViews.push({ ...v, buffer: nb }); } });
    orig.accessors.forEach((a, i) => { if (viewMap.has(a.bufferView)) { accMap.set(i, out.accessors.length); out.accessors.push({ ...a, bufferView: viewMap.get(a.bufferView) }); } });
  }
  walk.channels = structuredClone(ow.channels); walk.samplers = ow.samplers.map(s => ({ ...s, input: accMap.get(s.input) ?? s.input, output: accMap.get(s.output) ?? s.output }));
  walk.extras = { classic: 'original Walk (' + BASE + '), for ?gait=classic' };
  for (const s of walk.samplers) for (const k of ['input', 'output']) if (!out.accessors[s[k]]) throw new Error(id + ': missing accessor ' + s[k]);
  writeFileSync(DIR + id + '.classic.gltf', JSON.stringify(out, null, '\t') + '\n');
  writeFileSync(DIR + id + '.classic.far.json', git(id + '.far.json')); writeFileSync(DIR + id + '.classic.far.bin', git(id + '.far.bin'));
  console.log(id, 'classic written');
}
