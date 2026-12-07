#!/usr/bin/env node
// Builds "Ithren: Dawnmere Vale" from the live Undercroft RPG (client/undercroft) without forking it:
// copy the game + its few shared files, apply the build-time overlay (patches.mjs), add the standalone shell, scan for crypto.
//   node standalone/dawnmere/build.mjs [--out DIR] [--zip] [--desktop linux,win] [--mobile] [--electron-cache DIR]
// Outputs (DIR, default standalone/dawnmere/dist, git-ignored):
//   web/                      plain static build (any static host, itch.io: upload the zip)
//   ithren-dawnmere-vale-web.zip
//   desktop/<platform>/       Electron app folders; *.zip / *.tar.gz archives next to them
//   (--mobile) copies web/ into standalone/dawnmere/mobile/www for Capacitor (see mobile/README.md)
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { PATCHES, REPLACE_FILES, FORBIDDEN, SCRUB, applyPatches } from './patches.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '../..');
const CLIENT = path.join(REPO, 'client');
export const GAME = { id: 'ithren-dawnmere-vale', name: 'Ithren: Dawnmere Vale', short: 'Dawnmere Vale', version: JSON.parse(fs.readFileSync(path.join(HERE, 'package.json'), 'utf8')).version };

const args = process.argv.slice(2);
const opt = (k, d) => { const i = args.indexOf(k); return i >= 0 ? (args[i + 1] && !args[i + 1].startsWith('--') ? args[i + 1] : true) : d; };

// files the game needs outside client/undercroft (checked by the smoke: any 404 fails it)
const SHARED = ['dungeon/sys.js', 'dungeon/data.js', 'dungeon/progression-core.mjs',
  'assets/underground/models/crystal.glb', 'assets/underground/models/skullpile.glb', 'assets/underground/models/skull-lo.glb',
  'music/wilds/whispers-of-the-wilderness.mp3', 'music/wilds/beneath-the-hollow.mp3'];   // Derrik Hicks' Wilds score (vale-music.js; rights his, see LICENSES/MUSIC.txt)
const TEXT = /\.(m?js|cjs|html|css|json|md|txt|svg)$/i;

function walk(dir, base = dir, out = []) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walk(p, base, out); else out.push(path.relative(base, p).split(path.sep).join('/'));
  }
  return out;
}

export function collect() {
  const files = new Map();   // rel path (under web/) -> string | Buffer
  for (const rel of walk(path.join(CLIENT, 'undercroft'))) {
    if (/\.test\.mjs$/.test(rel) || /\.md$/i.test(rel)) continue;
    const abs = path.join(CLIENT, 'undercroft', rel), key = 'undercroft/' + rel;
    files.set(key, TEXT.test(rel) ? fs.readFileSync(abs, 'utf8') : fs.readFileSync(abs));
  }
  for (const rel of walk(path.join(CLIENT, 'vendor/three'))) { const abs = path.join(CLIENT, 'vendor/three', rel); files.set('vendor/three/' + rel, TEXT.test(rel) ? fs.readFileSync(abs, 'utf8') : fs.readFileSync(abs)); }
  for (const rel of SHARED) { const abs = path.join(CLIENT, rel); files.set(rel, TEXT.test(rel) ? fs.readFileSync(abs, 'utf8') : fs.readFileSync(abs)); }
  const errors = applyPatches(files, PATCHES);
  for (const [k, v] of files) if (typeof v === 'string' && k.startsWith('undercroft/')) { let t = v; for (const [re, rep] of SCRUB) t = t.replace(re, rep); files.set(k, t); }
  for (const [k, v] of Object.entries(REPLACE_FILES)) { if (!files.has(k)) errors.push(`${k}: file to replace is missing`); files.set(k, v); }
  // the page: same HUD markup as the live game, standalone title/loading text, the shell boots the game
  let html = files.get('undercroft/index.html');
  const swap = (a, b) => { if (!html.includes(a)) errors.push('index.html: missing ' + a.slice(0, 60)); html = html.split(a).join(b); };
  swap(html.match(/<title>[^<]*<\/title>/)[0], `<title>${GAME.name}</title>`);
  swap(html.match(/<meta name="description"[^>]*>/)[0], '<meta name="description" content="Ithren: Dawnmere Vale, a third-person fantasy action RPG.">');
  swap('<div class="t">THE RUIN OF<br>VAEL ITHREN</div>', '<div class="t">ITHREN<br><small style="font-size:.5em;letter-spacing:.3em">DAWNMERE VALE</small></div>');
  swap('Below the Ember Crossroads the pale builders left their halls, their lumen stones, and their dead.', 'The pale builders left their halls, their lumen stones, and their dead.');
  swap(html.match(/<div class="tip" id="loadTip">[^<]*<\/div>/)[0], '<div class="tip" id="loadTip">Saved automatically to your save slot</div>');
  swap('<link rel="stylesheet" href="style.css">', '<link rel="stylesheet" href="style.css">\n<link rel="stylesheet" href="shell/shell.css">\n<meta name="color-scheme" content="dark">');
  swap('<script type="module" src="game.js"></script>', '<script type="module" src="shell/shell.js"></script>');
  swap('<script type="module" src="../js/game-menu.mjs"></script>', '');   // the City's Settings gear: the standalone has its own options
  files.set('undercroft/index.html', html);
  // the standalone shell
  for (const rel of walk(path.join(HERE, 'shell'))) { const abs = path.join(HERE, 'shell', rel); files.set('undercroft/shell/' + rel, TEXT.test(rel) ? fs.readFileSync(abs, 'utf8') : fs.readFileSync(abs)); }
  files.set('undercroft/shell/version.js', `export const VERSION = ${JSON.stringify(GAME.version)};\nexport const BUILT = ${JSON.stringify(process.env.DV_BUILT || new Date().toISOString().slice(0, 10))};\n`);
  // licences that ship with the game
  for (const rel of walk(path.join(HERE, 'licenses'))) files.set('LICENSES/' + rel, fs.readFileSync(path.join(HERE, 'licenses', rel), 'utf8'));
  files.set('LICENSES/three.js-LICENSE.txt', fs.readFileSync(path.join(CLIENT, 'vendor/three/LICENSE'), 'utf8'));
  files.set('LICENSES/ASSET-CREDITS-undercroft.md', fs.readFileSync(path.join(CLIENT, 'undercroft/assets/ATTRIBUTION.md'), 'utf8').replace(/Burn City/g, 'the developers'));
  files.set('index.html', `<!doctype html><meta charset="utf-8"><title>${GAME.name}</title><meta http-equiv="refresh" content="0;url=undercroft/index.html"><script>location.replace('undercroft/index.html'+location.search)</script>`);
  files.set('version.json', JSON.stringify({ name: GAME.name, version: GAME.version }, null, 1));
  return { files, errors };
}

export function scan(files) {
  const hits = [];
  for (const [k, v] of files) {
    if (typeof v !== 'string' || k.startsWith('LICENSES/')) continue;
    v.split('\n').forEach((line, i) => { for (const re of FORBIDDEN) if (re.test(line)) hits.push(`${k}:${i + 1}: ${re} :: ${line.trim().slice(0, 120)}`); });
  }
  return hits;
}

function writeTree(files, dir) {
  fs.rmSync(dir, { recursive: true, force: true });
  for (const [k, v] of files) { const p = path.join(dir, k); fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, v); }
}

const ELECTRON = '39.8.10';
function electronZip(platform, cache) {
  const name = `electron-v${ELECTRON}-${platform}.zip`, p = path.join(cache, name);
  if (!fs.existsSync(p)) { fs.mkdirSync(cache, { recursive: true }); console.log('downloading', name); execFileSync('curl', ['-sfL', '-o', p, `https://github.com/electron/electron/releases/download/v${ELECTRON}/${name}`], { stdio: 'inherit' }); }
  return p;
}
function desktop(platform, out, web, cache) {
  const dir = path.join(out, 'desktop', `${GAME.id}-${platform}`);
  fs.rmSync(dir, { recursive: true, force: true }); fs.mkdirSync(dir, { recursive: true });
  execFileSync('unzip', ['-q', electronZip(platform, cache), '-d', dir]);
  const win = platform.startsWith('win32'), exe = win ? 'Ithren Dawnmere Vale.exe' : GAME.id;
  fs.renameSync(path.join(dir, win ? 'electron.exe' : 'electron'), path.join(dir, exe));
  fs.rmSync(path.join(dir, 'resources', 'default_app.asar'), { force: true });
  const app = path.join(dir, 'resources', 'app'); fs.mkdirSync(app, { recursive: true });
  for (const f of ['main.cjs', 'preload.cjs', 'steam.cjs']) fs.copyFileSync(path.join(HERE, 'desktop', f), path.join(app, f));
  fs.writeFileSync(path.join(app, 'package.json'), JSON.stringify({ name: GAME.id, productName: GAME.name, version: GAME.version, main: 'main.cjs', private: true }, null, 1));
  fs.cpSync(web, path.join(app, 'web'), { recursive: true });
  if (!win) { const sh = path.join(dir, 'start.sh'); fs.writeFileSync(sh, `#!/bin/sh\n# Launch ${GAME.name}. Falls back to --no-sandbox where the kernel has unprivileged user namespaces disabled.\ncd "$(dirname "$0")"\nif [ -r /proc/sys/kernel/unprivileged_userns_clone ] && [ "$(cat /proc/sys/kernel/unprivileged_userns_clone)" = 0 ]; then exec ./${exe} --no-sandbox "$@"; fi\nexec ./${exe} "$@"\n`); fs.chmodSync(sh, 0o755); }
  fs.writeFileSync(path.join(dir, 'README.txt'), `${GAME.name} ${GAME.version}\n\nRun "${win ? exe : 'start.sh'}". Saves live in your user profile (Electron userData), not in this folder.\nThird-party licences: resources/app/web/LICENSES and LICENSES.chromium.html.\n`);
  const arch = path.join(out, 'desktop', `${GAME.id}-${GAME.version}-${platform}` + (win ? '.zip' : '.tar.gz'));
  fs.rmSync(arch, { force: true });
  if (win) execFileSync('zip', ['-qr9', arch, path.basename(dir)], { cwd: path.dirname(dir) });
  else execFileSync('tar', ['-czf', arch, path.basename(dir)], { cwd: path.dirname(dir) });
  console.log('desktop', platform, '->', arch, (fs.statSync(arch).size / 1e6).toFixed(1), 'MB');
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  const out = path.resolve(opt('--out', path.join(HERE, 'dist')));
  const { files, errors } = collect();
  if (errors.length) { console.error('PATCH ERRORS (the live game changed under the standalone overlay):\n' + errors.join('\n')); process.exit(1); }
  const hits = scan(files);
  if (hits.length) { console.error('FORBIDDEN CONTENT in the standalone build:\n' + hits.join('\n')); process.exit(1); }
  const web = path.join(out, 'web'); writeTree(files, web);
  console.log(`web build: ${files.size} files -> ${web}`);
  if (opt('--zip')) { const z = path.join(out, `${GAME.id}-${GAME.version}-web.zip`); fs.rmSync(z, { force: true }); execFileSync('zip', ['-qr9', z, '.'], { cwd: web }); console.log('web zip ->', z, (fs.statSync(z).size / 1e6).toFixed(1), 'MB'); }
  const d = opt('--desktop'); if (d) for (const p of String(d === true ? 'linux,win' : d).split(',')) desktop({ linux: 'linux-x64', win: 'win32-x64', 'linux-arm64': 'linux-arm64', mac: 'darwin-arm64' }[p] || p, out, web, path.resolve(opt('--electron-cache', path.join(process.env.HOME || '/tmp', '.cache', 'dawnmere-electron'))));
  if (opt('--mobile')) { const www = path.join(HERE, 'mobile', 'www'); fs.rmSync(www, { recursive: true, force: true }); fs.cpSync(web, www, { recursive: true }); console.log('mobile www ->', www); }
}
