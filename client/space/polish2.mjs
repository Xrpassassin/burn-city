// Space visual polish pass 2 (Jan 1 2027, hark/polish-2; Derrik approved). Follow-up to pass 1 (space-fx.mjs, #1273).
// Kill switches: ?polish2=0 turns every item off; per item ?p2hangar=0 (outfitting-bay preview: deck, contact shadow,
// studio env), ?p2term=0 (GoF terminal look), ?p2hud=0 (phone HUD clipping fixes), ?p2cq=0 (nav labels never sit under
// the waypoint picker / HUD chrome), ?p2planet=0 (Meme Planet relief shading), ?p2sun=0 (one coherent sun sprite),
// ?p2wear=0 (ship hull wear). Budget: no lights in the City/space scene, no passes; the sun drops a draw (2 → 1), the
// globe swaps its program 1:1 in space (warmed by space-roam's compileAsync), hull wear is uniforms inside the existing
// ship programs (keys 'ship-q-w' / 'ship-hero-w' replace 'ship-q' / 'ship-hero'). DOM/CSS items add no draws.
export const P2_ITEMS = Object.freeze(['hangar', 'term', 'hud', 'cq', 'planet', 'sun', 'wear']);
export function polish2Config(search = '') {
  const q = new URLSearchParams(search || ''), all = q.get('polish2') !== '0';
  return Object.freeze(Object.fromEntries(P2_ITEMS.map(k => [k, all && q.get('p2' + k) !== '0'])));
}
export const P2 = polish2Config((() => { try { return location.search; } catch { return ''; } })());
export const POLISH2_ON = P2_ITEMS.some(k => P2[k]);

// ---- 6. the sun: ONE additive sprite whose texture carries the white-hot disc, a warm corona and faint rays, so the core
// and its glow can never read as two separate objects (pass 1 left a small hot core inside a 5x larger flat halo disc).
export function sunTexture(size = 512) {
  const c = document.createElement('canvas'); c.width = c.height = size; const g = c.getContext('2d'), h = size / 2;
  const rad = (stops) => { const r = g.createRadialGradient(h, h, 0, h, h, h); for (const [o, col] of stops) r.addColorStop(o, col); return r; };
  g.globalCompositeOperation = 'lighter';
  // wide soft corona (falls to 0 well inside the square: no visible disc edge)
  g.fillStyle = rad([[0, 'rgba(255,214,160,.55)'], [.08, 'rgba(255,196,130,.34)'], [.22, 'rgba(255,160,90,.12)'], [.5, 'rgba(255,120,60,.035)'], [1, 'rgba(255,100,50,0)']]); g.fillRect(0, 0, size, size);
  // faint rays (thin wedges, deterministic)
  g.save(); g.translate(h, h);
  for (let i = 0; i < 14; i++) {
    const a = i / 14 * Math.PI * 2 + (i % 2 ? .11 : 0), len = h * (i % 2 ? .55 : .9), w = .018 + (i % 3) * .006;
    const lg = g.createLinearGradient(0, 0, Math.cos(a) * len, Math.sin(a) * len); lg.addColorStop(0, 'rgba(255,230,190,.16)'); lg.addColorStop(1, 'rgba(255,200,140,0)');
    g.fillStyle = lg; g.beginPath(); g.moveTo(0, 0); g.lineTo(Math.cos(a - w) * len, Math.sin(a - w) * len); g.lineTo(Math.cos(a + w) * len, Math.sin(a + w) * len); g.closePath(); g.fill();
  }
  g.restore();
  // hot disc with a short bright falloff (limb) into the corona
  g.fillStyle = rad([[0, '#ffffff'], [.02, '#fffaf0'], [.03, 'rgba(255,240,205,.9)'], [.05, 'rgba(255,214,150,.45)'], [.1, 'rgba(255,190,120,.14)'], [.25, 'rgba(255,170,90,0)']]); g.fillRect(0, 0, size, size);
  return c;
}

// The Deep Space skybox panorama (client/assets/space/sky) has a painted sun on its horizon band (brightest spot at
// u .90 / v .52 of both tiers' maps → this model-space direction). With P2.sun the dome is turned so that painted sun sits
// exactly behind the sun sprite at SUN_DIR: one sun, not a sprite sun plus a painted one elsewhere in the sky. (Its
// dimmer twin at u .36 is ~165° away, so the two are never in view together.)
export const SKY_PAINTED_SUN = Object.freeze({ x: -.818, y: .058, z: -.573 });

// ---- 7. hull wear: procedural grime, panel streaks and scuffed edges from the hull's own model-space position (sticks to
// the ship, works on every instanced hull), strength/scale as shared uniforms. Applied inside space-ship-models.mjs fill().
export const WEAR = { value: .85 }, WEAR_SCALE = { value: .6 };
export const WEAR_VS_DECL = 'varying vec3 vShipP;\n';
export const WEAR_VS = '\n vShipP = position;';
export const WEAR_FS_DECL = `uniform float uShipWear; uniform float uShipWearScale; varying vec3 vShipP;
float shW3(vec3 p){p=fract(p*.3183099+.1);p*=17.;return fract(p.x*p.y*p.z*(p.x+p.y+p.z));}
float shWn(vec3 x){vec3 i=floor(x),f=fract(x);f=f*f*(3.-2.*f);return mix(mix(mix(shW3(i),shW3(i+vec3(1,0,0)),f.x),mix(shW3(i+vec3(0,1,0)),shW3(i+vec3(1,1,0)),f.x),f.y),mix(mix(shW3(i+vec3(0,0,1)),shW3(i+vec3(1,0,1)),f.x),mix(shW3(i+vec3(0,1,1)),shW3(i+vec3(1,1,1)),f.x),f.y),f.z);}
`;
// after <map_fragment>: darken grime patches, lighten scratch streaks along the hull (z = nose→tail), roughen the grime
export const WEAR_FS_MAP = `
 vec3 shP = vShipP * uShipWearScale;
 float shG = shWn(shP * .8) * .55 + shWn(shP * 2.6) * .3 + shWn(shP * 7.5) * .15;
 float shGrime = smoothstep(.4, .72, shG) * uShipWear;
 float shScr = smoothstep(.8, .95, shWn(vec3(shP.x * 14., shP.y * 14., shP.z * 1.2))) * smoothstep(.3, .55, shWn(shP * 1.3 + 5.)) * uShipWear;
 float shSoot = smoothstep(.55, .85, shWn(vec3(shP.x * 3., shP.y * 3., shP.z * .35) + 2.)) * uShipWear;
 diffuseColor.rgb *= (1. - .5 * shGrime) * (1. - .25 * shSoot);
 diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * 1.45 + .05, shScr * .7);`;
export const WEAR_FS_ROUGH = `
 roughnessFactor = clamp(roughnessFactor + shGrime * .25 - shScr * .15, .04, 1.);`;

// ---- 2/3/4. DOM polish (terminal look, phone HUD clipping, nav labels clear of the waypoint picker)
let styled = false;
export function polish2Css() {
  if (styled || typeof document === 'undefined') return; styled = true;
  let css = '';
  if (P2.term) css += `
body .gofSheet{background:radial-gradient(120% 60% at 50% 0%,#3a1c0a66,transparent 60%),linear-gradient(#1c1009f4,#0b0705f6);border-color:#ffa35a99;box-shadow:0 0 0 1px #00000088,0 10px 40px #000a,0 0 32px #ff6a2a30,inset 0 1px 0 #ffd3a033,inset 0 0 46px #ff8a3a14}
body .gofSheet::before{content:'';position:absolute;left:14px;right:14px;top:0;height:2px;border-radius:2px;background:linear-gradient(90deg,transparent,#ffb35c,#fff1d6 50%,#ffb35c,transparent);opacity:.85;pointer-events:none}
body .gofSheet header b{text-shadow:0 0 10px #ff8a3a66}
body .gofSheet header .cr{padding:3px 6px;border-radius:7px;background:#ffb35c14;box-shadow:inset 0 0 0 1px #ffb35c3a}@media (max-width:400px){body .gofSheet header{flex-wrap:wrap;row-gap:2px}body .gofSheet header b{flex:1 0 calc(100% - 64px)}body .gofSheet header .cr{order:3;flex:0 0 auto;margin-top:-2px}}
body .gofTabs{border-bottom:1px solid #ff9a4a2a;margin:0 0 6px;padding-bottom:6px}
body .gofTabs button{background:#1d1009cc;border-color:#ff9a4a44;letter-spacing:.03em}
body .gofTabs button[aria-selected=true]{background:linear-gradient(#ff9a4a40,#ff9a4a1a);box-shadow:inset 0 -2px 0 #ffb35c,0 0 12px #ff8a3a33}
body .gofSheet button:not(:disabled):active{transform:translateY(1px);filter:brightness(1.15)}
body .gofSheet button.pri{background:linear-gradient(#ffa04a,#f06a1e);box-shadow:0 0 12px #ff7a2a55,inset 0 1px 0 #ffe0b0aa}
body .gofRow{border-top-color:#ff9a4a1f;border-radius:8px;padding:6px 4px}
body .gofRow:nth-child(even){background:#ffb35c07}
body .gofRow .n small{color:#d7ae84}
body .gofPt{box-shadow:inset 0 0 0 1px #ffb35c33,0 0 10px #000a}
body .gofBody{scrollbar-width:thin;scrollbar-color:#ff9a4a55 transparent;mask-image:linear-gradient(#000 calc(100% - 14px),#0000);-webkit-mask-image:linear-gradient(#000 calc(100% - 14px),#0000)}
body .gofNote{color:#ffd79a;text-shadow:0 0 8px #ff8a3a55}`;
  if (P2.hud) css += `
body #bcSpPrompt{max-width:min(260px,calc(100vw - 24px));box-sizing:border-box;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
@media (max-width:340px){body #bcSpPrompt{font-size:.92em}}
@media (max-height:440px){body .gofSheet{max-height:calc(100dvh - 12px);bottom:max(6px,env(safe-area-inset-bottom))}body #bcGofHangar .gh{height:100dvh}body #bcGofHangar .pv{height:clamp(84px,26dvh,120px)}body #bcGofHangar .bars{font-size:11px;gap:2px 12px}}`;
  if (P2.cq) css += `
body .gofMarks .sr-m span{display:inline-block;max-width:min(46vw,230px);overflow:hidden;text-overflow:ellipsis;vertical-align:middle}
body .gofMarks .sr-m.p2hide span,.sr-m.p2hide span{visibility:hidden}body .gofMarks .sr-m.p2l,.sr-m.p2l{flex-direction:row-reverse}`;
  if (!css) return;
  const s = document.createElement('style'); s.id = 'bcPolish2Css'; s.textContent = css; document.head.append(s);
}

// HUD chrome a nav label must stay clear of (the waypoint picker first). Rects are cached for 400 ms (one layout read per
// element, not per marker per frame).
const KEEP = ['#bcSpWaypoint', '#bcSpCue', '#bcSpDock', '#bcSpaceHud .top', '#bcSw .vit', '#bcWarBadge', '#bcMenuGear'];
let keepAt = 0, keepRects = [];
export function hudKeepouts(now = performance.now()) {
  if (now - keepAt < 400) return keepRects; keepAt = now; keepRects = [];
  for (const q of KEEP) for (const e of document.querySelectorAll(q)) { const r = e.getBoundingClientRect(); if (r.width > 4 && r.height > 4 && getComputedStyle(e).visibility !== 'hidden') keepRects.push({ l: r.left - 4, t: r.top - 4, r: r.right + 4, b: r.bottom + 4 }); }
  return keepRects;
}
// which side of its diamond a nav label goes: (cx, cy) = diamond centre on screen, w/h = label row size (diamond included).
// 'r' = the normal layout (text to the right), 'l' = text flipped to the left of the diamond, 'hide' = text hidden (the
// diamond stays) when both sides hit HUD chrome or leave the screen.
export function labelSide(cx, cy, w, h, vw, vh, rects = hudKeepouts()) {
  const t = cy - h / 2, b = cy + h / 2;
  const free = (l, r) => l >= 2 && r <= vw - 2 && t >= 0 && b <= vh && !rects.some(k => l < k.r && r > k.l && t < k.b && b > k.t);
  if (free(cx - 6, cx - 6 + w)) return 'r';
  if (free(cx + 6 - w, cx + 6)) return 'l';
  return 'hide';
}
