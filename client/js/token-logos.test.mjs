// token-logos client tests: atlas maths, CSS sprite, badge spot, kill switch, wiring (one draw on medium/high compiled at boot,
// zero extra draws on low, quarter plates painted from the same atlas, cards). Run: node client/js/token-logos.test.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as TL from './token-logos.mjs';

// ---- atlas cells: 16 columns, flipY texture (v grows upward), half-texel inset
let [u0, v0, du, dv] = TL.cellRect(0, 16, 2, 64);
assert.ok(Math.abs(u0 - .5 / 1024) < 1e-9 && Math.abs(v0 - (.5 + .5 / 128)) < 1e-9, 'cell 0 = top-left'); assert.ok(Math.abs(du - (1 / 16 - 1 / 1024)) < 1e-9 && Math.abs(dv - (.5 - 1 / 128)) < 1e-9);
[u0, v0] = TL.cellRect(17, 16, 2, 64); assert.ok(Math.abs(u0 - (1 / 16 + .5 / 1024)) < 1e-9 && Math.abs(v0 - .5 / 128) < 1e-9, 'cell 17 = second row, second column');
for (let i = 0; i < 40; i++) { const r = TL.cellRect(i, 16, 3, 32); assert.ok(r[0] >= 0 && r[1] >= 0 && r[0] + r[2] <= 1 && r[1] + r[3] <= 1); }
// ---- CSS sprite (low tier labels)
assert.deepEqual(TL.spriteCss(0, 16, 2, 15), { pos: '0px 0px', size: '240px 30px' });
assert.deepEqual(TL.spriteCss(18, 16, 2, 15), { pos: '-30px -15px', size: '240px 30px' });
// ---- urls only for real issuer-currency keys (no path tricks)
assert.equal(TL.logoUrl('rwgNTwrsZKPe7xYCy4emjFAYpgnuioHSkd-4255524E00000000000000000000000000000000'), '/api/logos/t/rwgNTwrsZKPe7xYCy4emjFAYpgnuioHSkd-4255524E00000000000000000000000000000000.webp');
for (const bad of ['', null, '../x', 'XRP', 'rwgNTwrsZKPe7xYCy4emjFAYpgnuioHSkd-../../etc', 'javascript:alert(1)']) assert.equal(TL.logoUrl(bad), null, String(bad));
// ---- badge sits above the roof, inside the spire's lower part, readable size
const b = TL.badgeSpot({ roofY: 80, spH: 20, roofCw: 4 }); assert.ok(b.y > 80 && b.y < 100); assert.ok(b.size >= 3.2 && b.size <= 9);
assert.equal(TL.badgeSpot({ roofY: 10, spH: 2, roofCw: 20 }).size, 9); assert.equal(TL.badgeSpot({ roofY: 10, spH: 2, roofCw: .5 }).size, 3.2);
assert.ok(Math.abs(TL.badgeSpot({ roofY: 90, spH: 10, roofCw: 2, h0: 107 }).size - 6.42) < .01, 'tall slim towers get a readable badge (6% of the height)');
// ---- kill switch
assert.equal(TL.logosOff('?logos=0'), true); assert.equal(TL.logosOff('?debug=1'), false); assert.equal(TL.logosOff(''), false);
// ---- loadLogos: off, server off, bad atlas url -> null (towers keep no logo, nothing throws)
assert.equal(await TL.loadLogos({ search: '?logos=0' }), null);
assert.equal(await TL.loadLogos({ search: '', fetchImpl: async () => ({ ok: true, json: async () => ({ ok: false, enabled: false }) }) }), null);
assert.equal(await TL.loadLogos({ search: '', fetchImpl: async () => ({ ok: true, json: async () => ({ ok: true, keys: {}, atlas: { 64: 'https://evil.example/a.webp' } }) }) }), null, 'atlas must come from our origin');
assert.equal(await TL.loadLogos({ search: '', fetchImpl: async () => ({ ok: false }) }), null);

// ---- wiring
const app = readFileSync(new URL('./app.js', import.meta.url), 'utf8'), mcs = readFileSync(new URL('./memes-circle.mjs', import.meta.url), 'utf8'), mod = readFileSync(new URL('./token-logos.mjs', import.meta.url), 'utf8');
assert.match(app, /from '\.\/token-logos\.mjs'/);
const cb = app.indexOf("const LOGO_CB=!logosOff(location.search)&&TIER!=='low'?crownBadges("), comp = app.indexOf("await stage(.92,'Compiling shaders')");
assert.ok(cb > 0 && cb < comp, 'crown badge mesh exists before the compile stage (its program is warmed with the city, no mid-session compile)');
assert.match(app, /TIER!=='low'\?crownBadges/, 'low tier: no crown-badge draw');
assert.match(app, /else towers\.forEach\(n=>\{if\(!n\.lblEl\|\|!L\.has\(n\.key\)\)return;const sp=document\.createElement\('span'\)/, 'low tier: logo in the DOM label (CSS sprite)');
assert.match(app, /class="tok-logo" src="\$\{logoUrl\(n\.key\)\}"/, 'tower card logo');
assert.ok(!/new THREE\.PointLight/.test(mod), 'no lights');
assert.match(mod, /mesh\.name = 'logo-crowns'/); assert.match(mod, /new THREE\.InstancedMesh\(geo, mat, max\)/, 'one instanced draw for every district badge');
assert.match(mcs, /const L = window\.__tokenLogos, lk = p\.t\.issuer \+ '-' \+ p\.t\.currency/, 'meme quarter plates painted from the logo atlas (0 extra draws)');
assert.match(mcs, /addEventListener\('bc-logos'/, 'plates repaint when the logos arrive');
assert.match(mcs, /showCard\(t\.label, rows, FOOT, extra, L && L\.has\(lk\) \? L\.url\(lk\) : null\)/, 'meme card logo');
assert.ok(!/xrpl\.to/.test(mod.replace(/\/\/.*$/gm, '')), 'no xrpl.to');
assert.match(readFileSync(new URL('../sw.js', import.meta.url), 'utf8'), /'js\/token-logos\.mjs'/, 'precached');
console.log('token-logos client tests ok');
