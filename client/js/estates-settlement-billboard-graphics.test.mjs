// Client unit tests for settlement billboard graphics: only same-origin YardMedia upload paths are ever used as textures.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { safeBillboardMediaUrl, isBillboardPiece, BILLBOARD_SURFACES } from './estates-settlement-builder.mjs';

const id = 'yu_' + 'a1b2c3d4e5'.repeat(2);
let passed = 0;
const ok = (c, label) => { assert.ok(c, label); passed++; console.log('ok   ' + label); };

ok(safeBillboardMediaUrl('/api/estates/yard-media/image?id=' + id) === '/api/estates/yard-media/image?id=' + id, 'accepts the same-origin YardMedia upload path');
for (const bad of [
  'https://evil.example/a.png', 'http://evil.example/a.png', '//evil.example/a.png', 'data:image/png;base64,AAAA', 'javascript:alert(1)', 'blob:https://x/y',
  '/api/estates/yard-media/image?id=../../etc/passwd', '/api/estates/yard-media/image?id=' + id + '&x=1', '/api/estates/yard-media/image?id=' + id + '#x',
  'https://x/api/estates/yard-media/image?id=' + id, ' /api/estates/yard-media/image?id=' + id, '/api/estates/yard-media/image?id=yu_<script>',
  '/api/estates/yard-media/image?id=yu_123', null, undefined, 42, { toString: () => '/api/estates/yard-media/image?id=' + id }
]) ok(safeBillboardMediaUrl(bad) === null, 'rejects ' + JSON.stringify(bad ?? String(bad)));

ok(isBillboardPiece({ id: 'neon_billboard_frame' }) && isBillboardPiece({ id: 'roadside_sign_frame' }) && isBillboardPiece({ id: 'x', billboard: true }), 'billboard pieces recognised');
ok(!isBillboardPiece({ id: 'bench' }) && !isBillboardPiece({ id: 'streetlamp_post' }) && !isBillboardPiece(null), 'non-billboard pieces rejected');

const catalog = JSON.parse(fs.readFileSync(new URL('../data/estate-settlement-prefabs.json', import.meta.url), 'utf8'));
const flagged = catalog.pieces.filter(p => p.billboard).map(p => p.id).sort();
assert.deepEqual(flagged, ['neon_billboard_frame', 'roadside_sign_frame']); passed++; console.log('ok   catalog flags exactly the two billboard/sign pieces');
for (const pid of flagged) ok(BILLBOARD_SURFACES[pid] && BILLBOARD_SURFACES[pid].w > 0 && BILLBOARD_SURFACES[pid].h > 0, 'display surface defined for ' + pid);

const src = fs.readFileSync(new URL('./estates-settlement-builder.mjs', import.meta.url), 'utf8');
ok(src.includes("'/api/estates/yard-media/upload?propertyId='"), 'uploads go through the existing YardMedia upload route');
ok(/gd\.dead = true;[\s\S]{0,120}releaseTexture/.test(src) && src.includes('texCache.delete(url)'), 'graphic textures are released/disposed when billboards are re-rendered');
ok(src.includes("min-height:44px") , 'graphic controls keep 44px tap targets');
console.log(passed + ' client checks passed');
