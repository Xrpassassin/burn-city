// Black-hole dive: fly into a token singularity, feel real time dilation, cross the event horizon into BURN City's past.
// Pure maths/state: blackhole-dive-core.mjs. Visual only: never touches hole sizing, market data or market weather.
// - Up close only: nothing (lens, time speed-up, blue-shift, audio, drift, HUD) until a FLYING pilot is within 1.35 R of a hole's
//   centre (just outside the black sphere); it all ramps in by 1.1 R (core APPROACH_K / RAMP_K). Walking / driving / grounded
//   jetpack players are never eligible.
// - Lens: ONE screen-space ShaderPass inserted after the City's `sanitize` pass at boot (disabled, zero cost, until a pilot is that close,
//   compiled with compileAsync at boot, so no mid-session program). Medium/high tiers integrate photon paths around the hole
//   (Schwarzschild null geodesics written as x'' = −1.5 h² x / r⁵, the formulation in Riccardo Antonelli's "Schwarzschild ray
//   tracing" write-up for starless; the equation only: no starless code is used here, starless itself is GPL-3.0) with a thin
//   accretion disk (ISCO at 3 rs, Novikov–Thorne-like temperature profile, Doppler beaming + gravitational redshift, blackbody colour
//   from Tanner Helland's published curve fit); low tier uses the analytic shadow (Synge) + weak-field deflection (2 rs / b), flat disk.
//   All GLSL here is original to Burn City (repo licence); credits in city-credits.html.
// - Time: dτ/dt = sqrt(1 − rs/r). The HUD shows your clock vs the City clock; the outside world animates faster (window.__timeWarp,
//   capped 3× on screen; the HUD keeps the real ratio), CSS animations (ticker) speed up, background light is blue-shifted, music + a synth drone drop in pitch.
// - Horizon: spaghettification tunnel → fade → Replay (js/replay.js, the real day-by-day city history) opens two weeks before the
//   token's launch day with an era stamp. "Escape the singularity" (or Replay's ✕ Live) → white-hole flash → back outside the hole
//   in Fly mode, with how much City time passed while you were gone.
// Flags: ?bhdive=0 kill switch · ?bhtest=1 or ?debug=1 → window.__bhDive test hooks.
import * as THREE from 'three';
import {isJourney,JOURNEY_HORIZON_SECONDS} from './burn-journey.mjs';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { step, initial, visuals, MAX_BLUE, dilation, shadowAngle, driftSpeed, fmtClock, fmtSpan, pastDay, cityRate, SHADOW_K, HORIZON_S, RETURN_S } from './blackhole-dive-core.mjs';

const Q = new URLSearchParams(location.search);
const TEST = Q.get('bhtest') === '1' || Q.get('debug') === '1';
const TINT = { BURN: [.52, .2, .98], IMM: [.08, .78, .83], XRPyro: [1, .3, .07] };
const NAMES = { BURN: 'BURN', IMM: 'IMM', XRPyro: 'XRPyro' };

const FRAG = `uniform sampler2D tDiffuse;
uniform mat4 uInvProj,uCamWorld,uViewProj;
uniform vec3 uHole,uDiskN,uTint,uSky;
uniform vec2 uC;
uniform float uRs,uLens,uTunnel,uFade,uFlash,uT,uBlue,uShadow,uDiskOut,uAsp;
varying vec2 vUv;
vec3 bb(float T){T=clamp(T,1000.,40000.)/100.;
 float r=T<=66.?1.:clamp(1.292936*pow(T-60.,-.1332047),0.,1.);
 float g=T<=66.?clamp(.3900816*log(T)-.6318414,0.,1.):clamp(1.129891*pow(T-60.,-.0755148),0.,1.);
 float b=T>=66.?1.:(T<=19.?0.:clamp(.5432068*log(T-10.)-1.1962541,0.,1.));return vec3(r,g,b);}
vec4 diskCol(vec3 q,vec3 vd,float ro){float r=length(q);
 float tn=pow(r,-.75)*pow(max(0.,1.-sqrt(3./r)),.25)/.2139;
 vec3 ph=normalize(cross(uDiskN,q));float be=min(.99,sqrt(.5/max(r-1.,.01)));float ga=inversesqrt(1.-be*be);
 float g=sqrt(max(0.,1.-1./r))/(ga*(1.-be*dot(ph,-vd)))/sqrt(max(.02,1.-1./ro));
 vec3 e1=normalize(cross(uDiskN,vec3(1.,0.,0.)));float a=atan(dot(q,cross(uDiskN,e1)),dot(q,e1));
 float sw=.72+.28*sin(a*5.+r*2.3-uT*2.4*pow(r,-1.5)*6.)*sin(r*7.-a*2.);
 vec3 c=bb(5200.*tn*g)*min(1.8,tn*g*g*g)*.5*sw;c=mix(c,c*uTint*2.2,.3);c/=1.+.6*max(c.r,max(c.g,c.b));
 float al=smoothstep(3.,3.35,r)*(1.-smoothstep(uDiskOut*.62,uDiskOut,r))*clamp(.15+.7*tn*g,0.,.85);return vec4(c,al);}
void main(){vec4 base=texture2D(tDiffuse,vUv);
 if(uLens<.001&&uTunnel<.001&&uFade<.001&&uFlash<.001){gl_FragColor=base;return;}
 vec4 vp=uInvProj*vec4(vUv*2.-1.,1.,1.);vec3 rd=normalize((uCamWorld*vec4(vp.xyz/vp.w,0.)).xyz);
 vec3 ro=-uHole/uRs;float r0=length(ro);if(r0<1.02){ro*=1.02/r0;r0=1.02;}
 vec3 L=cross(ro,rd);float h2=dot(L,L);float b=sqrt(h2);
 float cap=0.;vec3 v=rd;vec4 dk=vec4(0.);bool marched=false;
#if STEPS > 0
 if(b<10.){marched=true;vec3 p=ro;float rb=dot(ro,rd);
  if(r0>20.){float di=rb*rb-(r0*r0-400.);if(di>0.){float s=-rb-sqrt(di);if(s>0.)p=ro+rd*s;}}
  for(int i=0;i<STEPS;i++){float r2=dot(p,p);if(r2<1.){cap=1.;break;}
   float r=sqrt(r2);float h=clamp(.2*r,.04,3.);vec3 vn=v-1.5*h2*p/(r2*r2*r)*h;vec3 pn=p+vn*h;
   float d0=dot(p,uDiskN),d1=dot(pn,uDiskN);
   if(d0*d1<0.&&dk.a<.98){vec3 q=mix(p,pn,d0/(d0-d1));float rq=length(q);if(rq>2.9&&rq<uDiskOut){vec4 c=diskCol(q,normalize(vn),r0);dk.rgb+=(1.-dk.a)*c.rgb*c.a;dk.a+=(1.-dk.a)*c.a;}}
   p=pn;v=vn;if(r2>484.&&dot(p,v)>0.)break;}
  v=normalize(v);vec3 pe=-p-v*dot(-p,v);float pl=length(pe);if(cap<.5&&pl>1e-4)v=normalize(v+pe/pl*min(.3,1./max(length(p),1.)));}
#endif
 if(!marched){vec3 hd=normalize(-ro);float ca=clamp(dot(rd,hd),-1.,1.);
  if(acos(ca)<uShadow)cap=1.;
  else{vec3 pe=hd-rd*ca;float pl=length(pe);if(pl>1e-5){float al=min(1.4,2./max(b,1.))*(.5+.5*ca);v=normalize(rd*cos(al)+pe/pl*sin(al));}}
  float dn=dot(rd,uDiskN);if(abs(dn)>1e-4){float s=-dot(ro,uDiskN)/dn;if(s>0.){vec3 q=ro+rd*s;float rq=length(q);if(rq>2.9&&rq<uDiskOut&&(cap<.5||s<length(ro))){dk=diskCol(q,rd,r0);dk.rgb*=dk.a;}}}}
 vec3 col=vec3(0.);
 if(cap<.5){vec4 cl=uViewProj*vec4(v,0.);vec3 bg=uSky;
  if(cl.w>1e-4){vec2 uv=cl.xy/cl.w*.5+.5;vec2 uc=clamp(uv,.002,.998);bg=mix(texture2D(tDiffuse,uc).rgb,uSky,clamp(length(uv-uc)*3.,0.,1.));}
  float bs=clamp(uBlue-1.,0.,4.);bg=mix(bg,bg*vec3(.72,.95,1.45)+vec3(0.,.02,.07)*bs,clamp(bs*.6,0.,1.))*(1.+.12*bs);col=bg;}
 col+=vec3(1.,.8,.6)*exp(-pow((b-2.598)*10.,2.))*(cap<.5?.6:.2);
 col=col*(1.-dk.a)+dk.rgb;
 col=mix(base.rgb,col,uLens);
 if(uTunnel>.001){vec2 d=vUv-uC;float rr=length(d*vec2(uAsp,1.));vec3 ac=vec3(0.);
  for(int k=0;k<8;k++){ac+=texture2D(tDiffuse,uC+d*(1.-uTunnel*.11*float(k))).rgb;}ac/=8.;
  float a=atan(d.y,d.x);float st=pow(.5+.5*sin(a*41.+uT*2.+9.*sin(a*7.-uT)),8.);
  float cone=1.-smoothstep(.04,.04+.9*(1.-uTunnel),rr);
  vec3 sp=ac*vec3(.55,.75,1.6)*cone+mix(vec3(.4,.6,1.),vec3(1.,.35,.1),uTunnel)*st*smoothstep(.02,.5,rr)*uTunnel*1.4;
  col=mix(col,sp,smoothstep(0.,.35,uTunnel));}
 col=mix(col,vec3(0.),uFade);col=mix(col,vec3(1.,.97,.92),uFlash);
 gl_FragColor=vec4(col,base.a);}`;

const CSS = `#bhHud{position:fixed;left:50%;top:calc(env(safe-area-inset-top) + 68px);transform:translateX(-50%);z-index:66;width:min(92vw,360px);box-sizing:border-box;padding:7px 11px 8px;
 border-radius:12px;background:rgba(6,4,16,.78);border:1px solid #9a6bff88;color:#e9e2ff;font:12px/1.3 ui-monospace,Menlo,monospace;pointer-events:none;box-shadow:0 0 18px #6a2bff44}
#bhHud[hidden],#bhEscape[hidden],#bhStamp[hidden]{display:none}
#bhHud .t{display:flex;justify-content:space-between;gap:8px;font-weight:700;color:#cbb6ff;white-space:nowrap;overflow:hidden}#bhHud .t span{color:#9ffcff;font-weight:400}
#bhHud .bar{height:4px;margin:5px 0 4px;border-radius:2px;background:#ffffff1a;overflow:hidden}#bhHud .bar i{display:block;height:100%;width:100%;background:linear-gradient(90deg,#ff5a1a,#ffcf6a,#9ffcff);transform-origin:0 50%}
#bhHud .c{display:flex;justify-content:space-between;gap:6px;white-space:nowrap}#bhHud .c b{color:#fff}#bhHud .c .x{color:#ffcf6a}
#bhHud .s{margin-top:3px;color:#e9e2ffb0;font-size:11px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
#bhStamp{position:fixed;left:50%;top:calc(env(safe-area-inset-top) + 150px);transform:translateX(-50%);z-index:66;text-align:center;pointer-events:none;color:#ffe2c4;
 font:800 26px/1.1 ui-monospace,Menlo,monospace;letter-spacing:.06em;text-shadow:0 0 14px #ff7a1a,0 0 2px #000;transition:opacity .8s,transform .8s;max-width:92vw}
#bhStamp small{display:block;font:600 12px/1.4 ui-monospace,Menlo,monospace;letter-spacing:.02em;color:#ffe2c4d0;margin-top:4px}
#bhStamp.out{opacity:0;transform:translateX(-50%) translateY(-8px)}
#bhEscape{position:fixed;left:50%;bottom:calc(env(safe-area-inset-bottom) + 150px);transform:translateX(-50%);z-index:66;min-height:48px;padding:0 18px;border-radius:24px;
 border:1px solid #9ffcff;background:rgba(10,6,30,.88);color:#fff;font:700 15px ui-monospace,Menlo,monospace;box-shadow:0 0 18px #7a5cff88;cursor:pointer;touch-action:manipulation;white-space:nowrap}
@media (max-width:700px) and (min-height:501px){
 #bhHud{top:max(calc(env(safe-area-inset-top) + 202px),calc(var(--hz-rc-b,194px) + 8px))}
 #bhStamp{font-size:20px;top:max(calc(env(safe-area-inset-top) + 292px),calc(var(--hz-rc-b,194px) + 98px))}
 #bhEscape{bottom:calc(env(safe-area-inset-bottom) + 136px)}
}
@media (max-height:500px) and (orientation:landscape){
 #bhHud{top:calc(var(--hz-map-top,60px) + 4px);width:min(44vw,250px);font-size:10px;padding:5px 8px}
 #bhHud .c{gap:3px}#bhHud .s{display:none}#bhStamp{font-size:16px;top:calc(var(--hz-map-top,60px) + 65px)}
 /* The replay scrubber owns the bottom of a short phone. Put the exit by
    the clocks, not over the era caption or in the scrubber's path. */
 body.rpOn #bhEscape{left:auto;right:var(--right,12px);top:calc(var(--hz-map-top,60px) + 4px);bottom:auto!important;transform:none;width:min(24vw,145px);box-sizing:border-box;padding:0 8px;white-space:normal;font-size:12px;line-height:1.2}

}
body.bh-dive #tip,body.bh-dive #tapTip{display:none!important}`;

function init(c) {
  const { C, comp, U } = c, R = c.R, BC = window.__BC;
  const TIER = c.TIER || 'medium', MOBILE = !!c.MOBILE;
  const journey = isJourney(Q,window.__planetCity), horizonS = journey && !matchMedia('(prefers-reduced-motion: reduce)').matches && !MOBILE ? JOURNEY_HORIZON_SECONDS : HORIZON_S;
  const STEPS = TIER === 'low' ? 0 : MOBILE ? 24 : TIER === 'high' ? 56 : 36;
  const uni = {
    tDiffuse: { value: null }, uInvProj: { value: new THREE.Matrix4() }, uCamWorld: { value: new THREE.Matrix4() }, uViewProj: { value: new THREE.Matrix4() },
    uHole: { value: new THREE.Vector3() }, uDiskN: { value: new THREE.Vector3(0, 0, 1).applyAxisAngle(new THREE.Vector3(1, 0, 0), -1.24) },
    uTint: { value: new THREE.Vector3(...TINT.BURN) }, uSky: { value: new THREE.Vector3(.1, .1, .2) }, uC: { value: new THREE.Vector2(.5, .5) },
    uRs: { value: 1 }, uLens: { value: 0 }, uTunnel: { value: 0 }, uFade: { value: 0 }, uFlash: { value: 0 }, uT: { value: 0 }, uBlue: { value: 1 },
    uShadow: { value: 0 }, uDiskOut: { value: 2.2 * SHADOW_K }, uAsp: { value: innerWidth / innerHeight } };
  // a ShaderMaterial (not a plain shader object) so ShaderPass keeps these exact uniform objects instead of cloning them
  const pass = new ShaderPass(new THREE.ShaderMaterial({ uniforms: uni, defines: { STEPS },
    vertexShader: 'varying vec2 vUv;void main(){vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}', fragmentShader: FRAG }));
  pass.enabled = false;
  const at = comp.passes.indexOf(c.sanitize);
  comp.insertPass(pass, at >= 0 ? at + 1 : 1);
  // warm the one program now (tip 25: no new programs mid-session), against the composer's own render target
  (async () => { const m = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), pass.material), cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1), rt0 = R.getRenderTarget();
    try { R.setRenderTarget(comp.readBuffer); const job = R.compileAsync ? R.compileAsync(m, cam) : R.compile(m, cam); R.setRenderTarget(rt0); await job; } catch (e) { R.setRenderTarget(rt0); }
    m.geometry.dispose(); })();

  const st0 = document.createElement('style'); st0.textContent = CSS; document.head.appendChild(st0);
  const hud = document.createElement('div'); hud.id = 'bhHud'; hud.hidden = true; hud.setAttribute('role', 'status'); hud.setAttribute('aria-live', 'off');
  hud.innerHTML = '<div class="t"><b id="bhTitle">⚫ BURN singularity</b><span id="bhR"></span></div><div class="bar"><i id="bhBar"></i></div>' +
    '<div class="c"><span>Your clock <b id="bhMe">00:00.0</b></span><span>City <b id="bhCity">00:00.0</b></span><span class="x" id="bhX">×1.00</span></div><div class="s" id="bhSub"></div>';
  const stamp = document.createElement('div'); stamp.id = 'bhStamp'; stamp.hidden = true;
  const esc = document.createElement('button'); esc.id = 'bhEscape'; esc.hidden = true; esc.type = 'button'; esc.textContent = '⟲ Escape the singularity';
  document.body.append(hud, stamp, esc);
  const $ = id => document.getElementById(id), put = (id, v) => { const e = $(id); if (e.textContent !== v) e.textContent = v; };

  let s = initial(), wantEscape = false, pastFailed = false, from = null, prevMode = 'fly', placed = false, payoffT = 0, payoff = null, stampT = 0, rp = null;
  esc.onclick = () => { wantEscape = true; };
  const V = new THREE.Vector3(), H = new THREE.Vector3(), D = new THREE.Vector3(), M = new THREE.Matrix4();
  const holeOf = token => (window.__ammLock?.holes?.() || []).find(h => h.token === token) || null;
  function probe() {
    const mode = window.__burnMode ? window.__burnMode() : 'orbit';
    const pp = window.__citySpace?.pilotPos?.();
    if (pp) return { p: pp, how: 'cb1' };
    if (mode === 'fly') return { p: C.position, how: mode };
    if (mode === 'explore' && window.__jet?.fly && !c.P?.onGround) return { p: C.position, how: mode };   // jetpack airborne only: walkers never trigger it
    return null;
  }
  function blocked() {
    const b = document.body.classList;
    return !!(window.__burnTowerOpen || window.__cityPaused || window.__estatesIslandLive?.active || b.contains('wl-travel') || b.contains('rpOn') || b.contains('bc-space') || b.contains('bc-iss') || !(C.layers.mask & 1));
  }
  // ---- outside-world speed-up: shader clock (app.js reads __timeWarp), CSS animations (ticker), music + drone pitch ----
  let anims = [], animT = 0, drone = null;
  function setWarp(w) {
    window.__timeWarp = w > 1.01 ? w : 1;
    animT -= 1; if (animT > 0) return; animT = 15;
    try { if (w > 1.01) { anims = document.getAnimations(); anims.forEach(a => { a.playbackRate = w; }); } else if (anims.length) { anims.forEach(a => { try { a.playbackRate = 1; } catch (e) { } }); anims = []; } } catch (e) { }
  }
  function sound(tau, on) {
    try { window.__cityMusic?.rate?.(on ? .5 + .5 * tau : 1); } catch (e) { }
    const au = c.audio && c.audio(); if (!au || !au.AC || !au.master) return;
    if (on && au.on && !drone) { const AC = au.AC, o = AC.createOscillator(), f = AC.createBiquadFilter(), g = AC.createGain(); o.type = 'sawtooth'; f.type = 'lowpass'; f.frequency.value = 220; g.gain.value = 0; o.connect(f).connect(g).connect(au.master); o.start(); drone = { o, f, g, AC }; }
    if (drone) { const t0 = drone.AC.currentTime; drone.o.frequency.setTargetAtTime(28 + 82 * tau, t0, .25); drone.g.gain.setTargetAtTime(on && au.on ? .05 + .07 * (1 - tau) : 0, t0, .3);
      if (!on) { const d = drone; drone = null; setTimeout(() => { try { d.o.stop(); d.o.disconnect(); d.g.disconnect(); } catch (e) { } }, 900); } }
  }
  function placeOutside() {
    const h = holeOf(s.token) || (from && from.hole); if (!h) return;
    H.set(h.x, h.y, h.z); D.copy(from ? from.dir : V.set(0, .25, 1)).normalize();
    C.position.copy(H).addScaledVector(D, 3.2 * h.R); C.lookAt(H);
    if (BC?.orbit) BC.orbit.enabled = true;
    const back = prevMode === 'explore' && c.P && c.groundAt ? 'explore' : 'fly';
    if (back === 'explore') { const x = C.position.x, z = C.position.z; c.P.pos.set(x, c.groundAt(x, z, 0), z); c.P.vel && c.P.vel.set(0, 0, 0); }
    window.__setBurnMode && window.__setBurnMode(back);
  }
  function placeEscape() {   // sit just above Replay's bar, whatever its height on this screen
    const rb = document.getElementById('rpBar')?.getBoundingClientRect();
    if (rb && rb.height > 0) esc.style.bottom = Math.round(innerHeight - rb.top + 12) + 'px';
  }
  async function openPast() {
    try { rp = await BC.replay(); await rp.open({ at: Hh => pastDay(Hh, s.token) }); } catch (e) { console.warn('bh past', e); }
    if (!rp || !rp.on) { pastFailed = true; return; }
    const Hh = rp.history, day = Math.floor(rp.day), d = new Date(Hh.d0 + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + day);
    const launch = Hh.tok?.[s.token]?.l, lead = Number.isFinite(launch) ? launch - day : 0;
    stamp.innerHTML = `BURN CITY · ${d.toLocaleDateString([], { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }).toUpperCase()}<small>${lead > 0 ? `${lead} days before ${NAMES[s.token] || s.token} existed` : 'beyond the event horizon'}</small>`;
    stamp.hidden = false; stamp.classList.remove('out'); stampT = 0; esc.hidden = false; placeEscape();
  }
  function render(vis) {
    const on = vis.lens > 0 || vis.tunnel > 0 || vis.fade > 0 || vis.flash > 0;
    pass.enabled = on;
    window.__ammLock?.hide?.((vis.lens >= .6 || s.phase === 'past') && s.token ? s.token : null);   // keep the drawn sphere until the lens has mostly faded in   // in the past the token isn't born yet
    if (!on) return;
    const h = holeOf(s.token) || (from && from.hole); if (!h) { pass.enabled = false; return; }
    C.updateMatrixWorld(); M.copy(C.matrixWorld).invert();
    uni.uInvProj.value.copy(C.projectionMatrixInverse); uni.uCamWorld.value.copy(C.matrixWorld); uni.uViewProj.value.multiplyMatrices(C.projectionMatrix, M);
    H.set(h.x, h.y, h.z); uni.uHole.value.copy(H).sub(C.position);
    const rs = h.R / SHADOW_K, r = Math.max(rs * 1.02, uni.uHole.value.length());
    uni.uRs.value = rs; uni.uShadow.value = shadowAngle(r, rs); uni.uBlue.value = s.phase === 'approach' ? 1 + (Math.min(MAX_BLUE, 1 / Math.max(.2, dilation(r, rs))) - 1) * (vis.k || 0) : 1;
    uni.uLens.value = vis.lens; uni.uTunnel.value = vis.tunnel; uni.uFade.value = vis.fade; uni.uFlash.value = vis.flash; uni.uT.value = U?.t?.value || 0;
    uni.uTint.value.set(...(TINT[s.token] || TINT.BURN)); uni.uAsp.value = innerWidth / innerHeight;
    const fc = c.S?.fog?.color; if (fc) uni.uSky.value.set(fc.r, fc.g, fc.b);
    V.copy(H).project(C); if (V.z < 1 && Math.abs(V.x) < 1.5 && Math.abs(V.y) < 1.5) uni.uC.value.set(V.x * .5 + .5, V.y * .5 + .5); else uni.uC.value.set(.5, .5);
  }
  function hudFor(vis, dt, approach) {
    const quiet = journey && s.phase==='idle' && approach && approach.dist <= 3*approach.R && approach.dist > 1.35*approach.R && payoffT<=0;
    const show = quiet || vis.hud || s.phase === 'past' || payoffT > 0;
    if (hud.hidden === show) hud.hidden = !show;
    const op = s.phase === 'approach' && !(payoffT > 0) ? Math.min(1, (vis.k || 0) * 1.6).toFixed(2) : '1'; if (hud.style.opacity !== op) hud.style.opacity = op;
    document.body.classList.toggle('bh-dive', s.phase !== 'idle' && (s.phase !== 'approach' || vis.k > 0));
    if (!show) return;
    if(quiet){
      put('bhTitle','⚫ BURN singularity');put('bhR',Math.round(approach.dist)+' m');
      put('bhMe','00:00.0');put('bhCity','00:00.0');put('bhX','×1.00');
      $('bhBar').style.transform='scaleX(1)';
      put('bhSub','Approaching · fly toward the black core');
      return;
    }
    put('bhTitle', `⚫ ${NAMES[s.token] || s.token || ''} singularity`);
    const rate = s.phase === 'approach' ? cityRate(s.tau) : s.phase === 'return' ? 1 / dilation(4, 1) : 1 / .005;
    put('bhMe', fmtClock(s.proper)); put('bhCity', fmtClock(s.city)); put('bhX', `×${rate >= 100 ? Math.round(rate) : rate.toFixed(2)}`);
    $('bhBar').style.transform = `scaleX(${(s.phase === 'approach' ? s.tau : 0).toFixed(3)})`;
    if (s.phase === 'approach') {
      put('bhR', Number.isFinite(s.r) ? `r = ${(s.r / s.rs).toFixed(2)} rs` : '');
      put('bhSub', payoffT > 0 && payoff ? `Back outside · City aged ${fmtSpan(payoff.city)} while you were gone`
        : s.tau < .6 ? 'Your time is crawling. Fly into the core to cross the event horizon' : `Time flows at ${(s.tau * 100).toFixed(0)}% here · fly into the black core`);
    } else if (s.phase === 'horizon') { put('bhR', 'r < rs'); put('bhSub', 'Horizon crossed · falling into the past'); }
    else if (s.phase === 'past') { put('bhR', 'inside'); put('bhSub', 'Outside, the City clock races · Escape returns'); }
    else if (s.phase === 'return') { put('bhR', 'white hole'); put('bhSub', 'Escaping the singularity…'); }
    else if (payoffT > 0 && payoff) { put('bhR', ''); put('bhSub', `Back outside · City aged ${fmtSpan(payoff.city)} while you were gone`); }
  }
  let target = null;
  function frame(dt) {
    const pr = blocked() && s.phase === 'idle' ? null : probe();
    let inp = { dt, eligible: false };
    if (s.phase === 'idle' || s.phase === 'approach') {
      if (pr && !blocked()) {
        let best = null, bd = Infinity;
        for (const h of window.__ammLock?.holes?.() || []) { const d = Math.hypot(pr.p.x - h.x, pr.p.y - h.y, pr.p.z - h.z); const k = d / h.R; if (k < bd) { bd = k; best = { h, d }; } }
        if (s.phase === 'approach' && s.token) { const h = holeOf(s.token); if (h) best = { h, d: Math.hypot(pr.p.x - h.x, pr.p.y - h.y, pr.p.z - h.z) }; }
        if (best) { target = best.h; inp = { dt, eligible: true, token: best.h.token, R: best.h.R, dist: best.d, horizonS }; }
      }
    } else inp = { dt, eligible: true, token: s.token, R: s.R, dist: 0, pastOpen: !!(rp && rp.on), escape: wantEscape, pastFailed };
    const out = step(s, inp); s = out.s;
    for (const e of out.ev) {
      if (e === 'cross') {
        const h = target; prevMode = (window.__citySpace?.pilotPos?.()) ? 'cb1' : (window.__burnMode ? window.__burnMode() : 'fly');
        from = { hole: { ...h }, p0: (pr ? pr.p : C.position).clone(), dir: (pr ? pr.p : C.position).clone().sub(V.set(h.x, h.y, h.z)).normalize(), cam: C.position.clone() };
        if (prevMode === 'cb1') window.__citySpace?.abort?.();
        window.__setBurnMode && window.__setBurnMode('orbit'); if (BC?.orbit) BC.orbit.enabled = false;
        wantEscape = false; pastFailed = false; placed = false; rp = null; payoffT = 0;
        c.sfx?.whoosh?.();
      } else if (e === 'enterPast') { openPast(); }
      else if (e === 'leavePast') { wantEscape = false; esc.hidden = true; stamp.hidden = true; if (rp && rp.on) rp.close({ instant: true }); rp?.cancelTween?.(); placed = false; c.sfx?.whoosh?.(); }
      else if (e === 'home') { payoff = s.payoff; payoffT = 9;
        stamp.innerHTML = `BACK IN THE PRESENT<small>You were gone ${fmtSpan(payoff.proper)} · BURN City aged ${fmtSpan(payoff.city)}</small>`; stamp.hidden = false; stamp.classList.remove('out'); stampT = 0; }
    }
    const vis = visuals(s, { dist: inp.dist });
    if (s.phase === 'horizon' && from) {   // scripted fall toward the centre while the tunnel plays
      const k = Math.min(1, s.t / (s.horizonS || HORIZON_S)), d0 = from.cam.distanceTo(V.set(from.hole.x, from.hole.y, from.hole.z));
      D.copy(V).sub(from.cam).normalize(); C.position.copy(from.cam).addScaledVector(D, d0 * .9 * (1 - Math.pow(1 - k, 2)));
      C.up.set(Math.sin(k * 2.2) * .35, 1, 0).normalize(); C.lookAt(V); C.up.set(0, 1, 0);
    }
    if (s.phase === 'return') { if (rp?.on) { rp.close({ instant: true }); rp.cancelTween?.(); } if (!placed && s.t >= RETURN_S * .35) { placed = true; placeOutside(); } }
    if (s.phase === 'approach' && pr && pr.how === 'fly' && s.r < Infinity && target) {   // gentle drift toward the centre (Fly mode only, no real gravity)
      const v = driftSpeed(s.r, s.rs) * (vis.k || 0); if (v > 0) C.position.addScaledVector(D.set(target.x, target.y, target.z).sub(C.position).normalize(), v * dt);
    }
    if (s.phase === 'past') { stampT += dt; if (stampT > 5.5 && !stamp.classList.contains('out')) stamp.classList.add('out'); if (stampT > 6.5) stamp.hidden = true; if ((stampT * 4 | 0) !== ((stampT - dt) * 4 | 0)) placeEscape(); }
    if (payoffT > 0) { payoffT = Math.max(0, payoffT - dt); stampT += dt; if (payoffT < 1.2 && !stamp.classList.contains('out')) stamp.classList.add('out'); if (payoffT <= 0) stamp.hidden = true; }
    setWarp(s.phase === 'past' ? 1 : vis.warp);
    sound(vis.tauFx, (s.phase === 'approach' && vis.k > 0) || s.phase === 'horizon');
    render(vis); hudFor(vis, dt, inp.eligible ? inp : null);
  }
  (window.__preRender = window.__preRender || []).push((dt) => { try { frame(dt); } catch (e) { if (!init.err) { init.err = String(e && e.stack || e).slice(0, 300); console.warn('bh dive', e); } } });

  const api = { ready: true, state: () => ({ phase: s.phase, token: s.token, horizonS, r_rs: s.rs ? +(s.r / s.rs).toFixed(3) : null, tau: +s.tau.toFixed(4), proper: +s.proper.toFixed(2), city: +s.city.toFixed(2), payoff, steps: STEPS, pass: pass.enabled, warp: window.__timeWarp || 1, err: init.err || null, past: rp && rp.on ? Math.floor(rp.day) : null }) };
  if (TEST) Object.assign(api, {
    holes: () => window.__ammLock?.holes?.() || [],
    tp(token = 'BURN', k = 3, dir = [0.35, .25, 1], off = 0) {   // park the Fly camera k·R from the centre, looking at it (turned `off` rad)
      const h = holeOf(token); if (!h) return false; window.__setBurnMode && window.__setBurnMode('fly');
      D.set(...dir).normalize(); C.position.set(h.x, h.y, h.z).addScaledVector(D, k * h.R); C.lookAt(h.x, h.y, h.z); if (off) C.rotateY(off);
      const yp = c.input?.yp; if (yp) { const d = C.getWorldDirection(V); yp.yaw = Math.atan2(-d.x, -d.z); yp.pitch = Math.asin(Math.max(-1, Math.min(1, d.y))); }
      return true; },
    escape: () => { wantEscape = true; }, pass, uniforms: uni });
  window.__bhDive = api;
}

if (Q.get('bhdive') !== '0') (function wait(n = 0) {
  const c = window.__city;
  if (c && c.S && c.C && c.comp && c.sanitize && window.__BC?.replay && window.__setBurnMode && window.__ammLock?.holes) { try { init(c); } catch (e) { window.__bhDive = { ready: false, error: String(e) }; console.warn('bh dive disabled', e); } }
  else if (n < 240) setTimeout(() => wait(n + 1), 500);
})();
