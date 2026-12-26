// Fast checks for the standalone build (no browser): every overlay patch still applies to the live client/undercroft,
// the output has no crypto / City / network strings, the live game is untouched by the overlay, and the shell parses.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { collect, scan, GAME } from '../build.mjs';
import { PATCHES } from '../patches.mjs';
const HERE = path.dirname(fileURLToPath(import.meta.url)), REPO = path.resolve(HERE, '../../..');

const { files, errors } = collect();
assert.deepEqual(errors, [], 'overlay patches no longer match the live game:\n' + errors.join('\n'));
assert.deepEqual(scan(files), [], 'forbidden content in the standalone build');
assert.ok(PATCHES.length >= 20, 'patch list present');
// every shipped module parses as an ES module
for (const [k, v] of files) if (typeof v === 'string' && /\.(m?js)$/.test(k) && !k.startsWith('vendor/')) execFileSync(process.execPath, ['--input-type=module', '--check'], { input: v, stdio: ['pipe', 'ignore', 'pipe'] });
// the page boots the shell, not the game directly; no Burn City wording on it
const html = files.get('undercroft/index.html');
assert.match(html, /shell\/shell\.js/); assert.doesNotMatch(html, /src="game\.js"/); assert.doesNotMatch(html, /burn|crossroads/i);
assert.match(files.get('undercroft/game.js'), /const HOST = window\.__rpgHost \|\| null;/);
assert.doesNotMatch(files.get('undercroft/game.js'), /planet-entry-policy|returnToOrigin/);
assert.match(files.get('undercroft/ithren-net.js'), /never opens a socket/);
// the live game itself never references the standalone host or shell
for (const f of fs.readdirSync(path.join(REPO, 'client/undercroft'))) if (/\.(m?js|html)$/.test(f)) assert.doesNotMatch(fs.readFileSync(path.join(REPO, 'client/undercroft', f), 'utf8'), /__rpgHost|dvNative/, f);
// shipped assets all have a licence on the credits screen (CC0 / CC BY / OFL / MIT)
const credits = fs.readFileSync(path.join(HERE, '../shell/credits.js'), 'utf8');
for (const who of ['Quaternius', 'Kay Lousberg', 'Poly Haven', 'chrismartin1337', 'Abimael Gonzalez', 'Nick Scott', 'Cinzel', 'EB Garamond', 'three.js']) assert.ok(credits.includes(who), 'credits: ' + who);
// Derrik Hicks' music ships with its own rights notice and credit, and the files the vale music streams are in the build
assert.ok(credits.includes('Music by Derrik Hicks'), 'credits: music'); assert.match(files.get('LICENSES/MUSIC.txt') || '', /Music by Derrik Hicks/);
for (const f of ['music/wilds/whispers-of-the-wilderness.mp3', 'music/wilds/beneath-the-hollow.mp3']) assert.ok(Buffer.isBuffer(files.get(f)) && files.get(f).length > 1e6, f);
assert.match(files.get('undercroft/vale-music.js'), /\.\.\/music\/wilds\/whispers-of-the-wilderness\.mp3/);
for (const f of ['OFL-Cinzel.txt', 'OFL-EBGaramond.txt', 'CC-BY-4.0.txt', 'CC0-1.0.txt', 'three.js-LICENSE.txt']) assert.ok(files.has('LICENSES/' + f), f);
// no GPL in shipped code
for (const [k, v] of files) if (typeof v === 'string' && /\.(m?js|cjs)$/.test(k)) assert.doesNotMatch(v, /GNU General Public License|SPDX-License-Identifier:\s*GPL/i, k);
for (const f of ['main.cjs', 'preload.cjs', 'steam.cjs']) execFileSync(process.execPath, ['--check', path.join(HERE, '../desktop', f)]);
console.log(`standalone ${GAME.name} ${GAME.version}: ${PATCHES.length} patches apply, ${files.size} files, no forbidden content`);
