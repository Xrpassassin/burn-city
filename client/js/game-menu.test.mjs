// node client/js/game-menu.test.mjs — static checks for the game-style Settings menu (game-menu.mjs).
import assert from 'node:assert/strict';
import fs from 'node:fs';
const read = p => fs.readFileSync(new URL(p, import.meta.url), 'utf8');
globalThis.location = { search: '' };   // the module only boots when a document exists
const M = await import('./game-menu.mjs');
const html = read('../index.html'), src = read('./game-menu.mjs');
const sources = html + read('./fx2.js') + read('./aegis.js') + read('./app.js') + read('./extras.js') + read('./retain.js') + read('./wallet-chip.mjs') + read('./movement-games-menu.js') + read('./account-devices.mjs') + read('./city.js');

// every setting the menu adopts or proxies still exists, with the same id
for (const s of M.SPEC) {
  assert.ok(M.TABS.some(t => t[0] === s.tab), `${s.id}: unknown tab ${s.tab}`);
  assert.ok(s.title && s.desc && s.desc.length < 90, `${s.id}: needs a title and a one-line description`);
  const id = s.id.replace(/^f_/, '');
  assert.ok(sources.includes(`id="${s.id}"`) || sources.includes(`'${s.id}'`) || s.id.startsWith('f_') && read('./fx2.js').includes(`${id}:[`), `${s.id} no longer exists`);
}
// NFT character is a late-mounted XRPL-only city control, not a duplicate
// static element. Settings scans direct children as they arrive, and games or
// other chains may omit this control without inventing an empty action.
const city = read('./city.js');
assert.equal(M.SPEC.filter(s => s.id === 'nftAvatarOpen').length, 1);
assert.deepEqual(M.SPEC.find(s => s.id === 'nftAvatarOpen'), {
  id: 'nftAvatarOpen', tab: 'account', group: 'Player', title: 'NFT character',
  desc: 'Choose an NFT your connected XRPL wallet owns.', kind: 'action', label: 'Choose'
});
assert.match(city, /if\(cityRoom==='xrpl'&&settings\)\{/);
assert.match(city, /button\.id='nftAvatarOpen';button\.setAttribute\('aria-label','Choose NFT character'\)/);
assert.match(city, /void NftPick\.open\(SRV\);[\s\S]*?settings\.append\(row\)/);
assert.doesNotMatch(html, /id="nftAvatarOpen"/);
assert.match(src, /const el = \$\(s\.id\); if \(!el\) return;/);
assert.match(src, /new MutationObserver\(\(\) => scan\(\)\)\.observe\(sec/);

// the old in-HUD Settings controls are all covered (nothing silently dropped)
const sec = html.slice(html.indexOf('id="secSettings"'), html.indexOf('</details>', html.indexOf('id="secSettings"')));
for (const [, id] of sec.matchAll(/id="([^"]+)"/g)) if (id !== 'secSettings') assert.ok(M.SPEC.some(s => s.id === id || s.status === id), `#${id} from the old Settings is not in the menu`);
for (const k of ['alerts', 'realtime', 'whale', 'bag', 'recap', 'weather']) assert.ok(M.SPEC.some(s => s.id === 'f_' + k), `City feature ${k} missing`);
// wiring
assert.match(html, /<script type="module" src="js\/game-menu\.mjs"><\/script>/);
const sw = read('../sw.js'); assert.match(sw, /'js\/game-menu\.mjs'/, 'precached'); assert.match(sw, /const VERSION = 'bc-v\d+-/);
assert.match(src, /get\('menu'\) === 'classic'/, '?menu=classic kill switch');
for (const p of ['../arena/index.html', '../arena/homefront.html', '../dungeon/index.html', '../undercroft/index.html', '../memes-planet/index.html'])
  assert.match(read(p), /src="\.\.\/js\/game-menu\.mjs"/, `${p} has the Settings gear`);
assert.match(fs.readFileSync(new URL('../../standalone/dawnmere/build.mjs', import.meta.url), 'utf8'), /game-menu\.mjs"><\/script>', ''\)/, 'standalone strips the gear');
// the CI selectors other smokes rely on are untouched by this module
for (const sel of ['bcMoveGamesOpen', 'aegisNews', 'hzSettings']) assert.ok(!new RegExp(`id\\s*=\\s*['"]${sel}`).test(src), `${sel} must not be re-created here`);
assert.equal(M.TABS.filter(t => t[0] === 'destinations').length, 1);
assert.ok(!M.SPEC.some(s => s.id === 'bcMoveGamesOpen' || s.id === 'estatesPreviewLink'), 'no secondary destinations entries in other tabs');
assert.match(src,/--gm-accent:var\(--bc-ember/,'menu reuses each city palette');
assert.match(src,/mountDestinations\(directory\)/,'settings mounts a single existing directory');
// the gear never sits on the Space War hull/credits corner (pointer-events:none) or on a full-screen dialog (datapad map)
assert.ok(src.includes('#bcSw .vit') && /modalOpen\(\)\) \{ gear\.classList\.add\('gm-tucked'\)/.test(src), 'gear avoids Space War vitals and tucks behind modals');
console.log(`game-menu: ${M.SPEC.length} settings across ${M.TABS.length} tabs, classic switch, ${5} game pages wired`);

// A touch's implicit capture loss arrives between pointerup and click. The
// latch must remain held until actual click/cancel cleanup, never a second finger.
const press=M.createGearPressLatch();
assert.equal(press.active,false);assert.equal(press.begin(1),true);assert.equal(press.begin(2),false);
assert.equal(press.up(2),false);assert.equal(press.active,true);assert.equal(press.awaiting,false);
assert.equal(press.up(1),true);assert.equal(press.active,true);assert.equal(press.awaiting,true);
assert.equal(press.up(1),false);assert.equal(press.begin(2),false);assert.equal(press.matches(1),true);
assert.equal(press.release(),true);assert.equal(press.active,false);assert.equal(press.release(),false);
assert.equal(press.begin(3),true);assert.equal(press.release(),true);assert.equal(press.matches(3),false);
assert.match(src,/gear\.hidden\|\|gearPress\.active/,'all placement paths respect active press');
assert.match(src,/getComputedStyle\(gear\)\.transform/,'freeze actual painted position, not intended destination');
