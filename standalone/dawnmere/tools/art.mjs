// Store art for Ithren: Dawnmere Vale, rendered from in-game screenshots + the game's own fonts (Cinzel, OFL).
//   node standalone/dawnmere/tools/art.mjs <shotsDir> <kitDir>
// Writes Steam capsules/hero/logo/icons, Google Play + App Store icons and feature graphic, and 1920x1080 screenshots.
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
const HERE = path.dirname(fileURLToPath(import.meta.url)), REPO = path.resolve(HERE, '../../..');
const SHOTS = path.resolve(process.argv[2]), KIT = path.resolve(process.argv[3]);
let pw; try { pw = await import('playwright'); } catch (e) { pw = await import('/workspace/work/pw2/node_modules/playwright/index.mjs'); }
const { chromium } = pw.default || pw;
const FONTS = pathToFileURL(path.join(REPO, 'client/undercroft/assets/fonts')).href;
// Shots that still show the HUD (compass on top, bars/hotbar at the bottom corners) are cropped first, so store art never carries UI.
const HUD = new Set(['crossing-noon', 'redcap-fight', 'ruin-hall', 'thornmother']);
const shot = id => pathToFileURL(path.join(HUD.has(id) ? path.join(KIT, '.clean') : SHOTS, id + '.png')).href;
const CSS = `@font-face{font-family:Cinzel;font-weight:400 900;src:url(${FONTS}/Cinzel.woff2)}@font-face{font-family:Garamond;src:url(${FONTS}/EBGaramond.woff2)}
*{margin:0;box-sizing:border-box}html,body{width:100%;height:100%;overflow:hidden;background:transparent}
.bg{position:absolute;inset:0;background-size:cover;background-position:var(--pos,center)}
.vig{position:absolute;inset:0;background:radial-gradient(ellipse at var(--vx,50%) var(--vy,50%),transparent 25%,#0009 75%,#000d 100%)}
.shade{position:absolute;inset:0;background:linear-gradient(var(--dir,180deg),transparent 35%,#000c)}
.logo{position:absolute;display:flex;flex-direction:column;align-items:center;color:#f3dfa2;font-family:Cinzel;text-align:center;filter:drop-shadow(0 calc(var(--s)*.04) calc(var(--s)*.06) #000) drop-shadow(0 0 calc(var(--s)*.25) #f2b25a55)}
.sig{width:calc(var(--s)*.62);height:calc(var(--s)*.62);border:calc(var(--s)*.03) solid #d8b26a;transform:rotate(45deg);position:relative;margin-bottom:calc(var(--s)*.18);box-shadow:0 0 calc(var(--s)*.3) #f2b25a66,inset 0 0 calc(var(--s)*.14) #f2b25a55}
.sig:after{content:"";position:absolute;inset:22%;border-radius:50%;background:radial-gradient(circle,#fff6d6,#f2b25a 45%,transparent 72%)}
.nm{font-weight:700;font-size:var(--s);letter-spacing:.2em;line-height:.9;margin-right:-.2em;background:linear-gradient(180deg,#fff4cf 0%,#f3dfa2 40%,#b8893a 100%);-webkit-background-clip:text;color:transparent}
.sb{font-size:calc(var(--s)*.3);letter-spacing:.45em;margin-right:-.45em;color:#e8d6a8;margin-top:calc(var(--s)*.12)}
.icon{position:absolute;inset:0;background:radial-gradient(circle at 50% 42%,#4a2c12,#1a0f08 60%,#070405);display:flex;align-items:center;justify-content:center}
.icon .sig{--s:var(--is);margin:0}
.icon .I{position:absolute;font-family:Cinzel;font-weight:900;color:#f3dfa2;font-size:calc(var(--is)*.74);text-shadow:0 0 calc(var(--is)*.2) #f2b25a,0 calc(var(--is)*.03) 0 #000}`;
const logo = (s, style) => `<div class="logo" style="--s:${s}px;${style}"><div class="sig"></div><div class="nm">ITHREN</div><div class="sb">DAWNMERE VALE</div></div>`;
const JOBS = [
  // Steam (partner.steamgames.com graphical assets)
  { f: 'steam/header_capsule_920x430.png', w: 920, h: 430, bg: 'crossing-noon', pos: 'center 40%', logo: [96, 'left:50%;top:50%;transform:translate(-50%,-46%)'] },
  { f: 'steam/small_capsule_462x174.png', w: 462, h: 174, bg: 'redcap-fight', pos: 'center 55%', logo: [56, 'left:50%;top:50%;transform:translate(-50%,-46%)'], noSub: false },
  { f: 'steam/main_capsule_1232x706.png', w: 1232, h: 706, bg: 'fernhollow-morning', pos: 'center 45%', logo: [124, 'left:50%;top:44%;transform:translate(-50%,-50%)'] },
  { f: 'steam/vertical_capsule_748x896.png', w: 748, h: 896, bg: 'fernhollow-morning', pos: '50% center', dir: '0deg', logo: [96, 'left:50%;top:22%;transform:translate(-50%,-50%)'] },
  { f: 'steam/library_capsule_600x900.png', w: 600, h: 900, bg: 'greywatch-dusk', pos: '45% center', dir: '0deg', logo: [80, 'left:50%;top:20%;transform:translate(-50%,-50%)'] },
  { f: 'steam/library_hero_3840x1240.png', w: 3840, h: 1240, bg: 'greywatch-dusk', pos: 'center 45%', logo: null },
  { f: 'steam/library_logo_1280x720.png', w: 1280, h: 720, bg: null, logo: [200, 'left:50%;top:50%;transform:translate(-50%,-50%)'], transparent: true },
  { f: 'steam/page_background_1438x810.png', w: 1438, h: 810, bg: 'ruin-hall', logo: null, dim: .55 },
  { f: 'steam/community_icon_184x184.png', w: 184, h: 184, icon: 1 },
  { f: 'steam/client_icon_32x32.png', w: 32, h: 32, icon: 1 },
  // Google Play / App Store
  { f: 'mobile/play_feature_graphic_1024x500.png', w: 1024, h: 500, bg: 'crossing-noon', logo: [104, 'left:50%;top:50%;transform:translate(-50%,-46%)'] },
  { f: 'mobile/play_icon_512x512.png', w: 512, h: 512, icon: 1 },
  { f: 'mobile/appstore_icon_1024x1024.png', w: 1024, h: 1024, icon: 1, opaque: true },
  // in-game + desktop icons (committed into shell/ by hand when they change)
  { f: 'icons/icon-512.png', w: 512, h: 512, icon: 1 },
  { f: 'icons/icon-1024.png', w: 1024, h: 1024, icon: 1, opaque: true },
  { f: 'icons/title-bg.png', w: 1920, h: 1080, bg: 'greywatch-dusk', pos: 'center 50%', logo: null, dim: .2 },
];
// crop HUD bands: keep y 7%..87% of the frame (drops compass + bottom HUD corners)
{ const cdir = path.join(KIT, '.clean'); fs.mkdirSync(cdir, { recursive: true });
  const b0 = await chromium.launch(); const pg = await b0.newPage({ viewport: { width: 1920, height: 864 } });
  for (const id of HUD) { const ch = path.join(cdir, id + '.html'); fs.writeFileSync(ch, `<!doctype html><style>*{margin:0}body{width:1920px;height:864px;overflow:hidden}img{display:block;margin-top:-76px}</style><img src="${pathToFileURL(path.join(SHOTS, id + '.png')).href}">`);
    await pg.goto(pathToFileURL(ch).href, { waitUntil: 'load' }); await pg.screenshot({ path: path.join(cdir, id + '.png') }); }
  await b0.close(); }
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader'] });
for (const J of JOBS) {
  const page = await browser.newPage({ viewport: { width: J.w, height: J.h } });
  const is = Math.round(Math.min(J.w, J.h) * .62);
  let html = `<style>${CSS}</style>`;
  if (J.icon) html += `<div class="icon" style="--is:${Math.round(is * .7)}px"><div class="sig"></div><div class="I">I</div></div>`;
  else {
    if (J.bg) html += `<div class="bg" style="background-image:url(${shot(J.bg)});--pos:${J.pos || 'center'}"></div><div class="vig"></div>${J.logo ? `<div class="shade" style="--dir:${J.dir || '180deg'}"></div>` : ''}${J.dim ? `<div style="position:absolute;inset:0;background:#000;opacity:${J.dim}"></div>` : ''}`;
    if (J.logo) html += logo(J.logo[0], J.logo[1]);
  }
  const tmp = path.join(KIT, '.art.html'); fs.mkdirSync(KIT, { recursive: true }); fs.writeFileSync(tmp, `<!doctype html><html><body>${html}</body></html>`);
  await page.goto(pathToFileURL(tmp).href, { waitUntil: 'load' });
  await page.evaluate(() => document.fonts.ready); await page.waitForTimeout(200);
  const out = path.join(KIT, J.f); fs.mkdirSync(path.dirname(out), { recursive: true });
  await page.screenshot({ path: out, omitBackground: !!J.transparent });
  await page.close(); console.log('wrote', J.f);
}
fs.rmSync(path.join(KIT, '.art.html'), { force: true }); fs.rmSync(path.join(KIT, '.clean'), { recursive: true, force: true });
await browser.close();
