// Boarding shooter HUD (DOM; Dec 10 2026). Pairs with boarding-gunplay.mjs (the Conquest gunplay-core rules). First user: capital-ship boarding
// (client/space/capital-interior.mjs); written so any on-foot mode can mount it (e.g. Ground Conquest).
// Pieces: per-weapon crosshair (cross / dot / ring) whose arms open with the live spread (bloom), hit marker (white, orange =
// headshot, red = kill), scope overlay for scoped guns while aiming, damage-direction arcs, Halo-style shield + health
// bars, ammo / weapon / grenade readout, objective strip and event caption. Phone-first: nothing interactive here
// (buttons live with the mode's controls), pointer-events none, safe-area aware, sizes in px that read on a 390 px phone.
import { FPS_WEAPONS, crosshairGapPx, sightOverlay } from './boarding-gunplay.mjs';

const CSS = `#bcFps{position:fixed;inset:0;z-index:70;pointer-events:none;font:700 12px/1.2 system-ui;color:#fff;text-shadow:0 1px 2px #000}
#bcFps[hidden]{display:none}
#bcFps .xh{position:absolute;left:50%;top:50%;width:0;height:0}
#bcFps .xh i{position:absolute;background:#fff;box-shadow:0 0 2px #000;opacity:.92}
#bcFps .xh i.t{width:2px;height:9px;left:-1px;top:calc(-9px - var(--g))}#bcFps .xh i.b{width:2px;height:9px;left:-1px;top:var(--g)}
#bcFps .xh i.l{width:9px;height:2px;top:-1px;left:calc(-9px - var(--g))}#bcFps .xh i.r{width:9px;height:2px;top:-1px;left:var(--g)}
#bcFps .xh b{position:absolute;width:4px;height:4px;left:-2px;top:-2px;border-radius:50%;background:#fff;box-shadow:0 0 2px #000}
#bcFps .xh u{position:absolute;border:2px solid #fffc;border-radius:50%;box-shadow:0 0 2px #000;width:calc(var(--g) * 2);height:calc(var(--g) * 2);left:calc(-1 * var(--g) - 2px);top:calc(-1 * var(--g) - 2px)}
#bcFps .xh[data-s=dot] i,#bcFps .xh[data-s=dot] u,#bcFps .xh[data-s=cross] u,#bcFps .xh[data-s=ring] i{display:none}
#bcFps .xh.on-target i,#bcFps .xh.on-target b{background:#ff5a4a}#bcFps .xh.on-target u{border-color:#ff5a4a}
#bcFps .hm{position:absolute;left:50%;top:50%;width:26px;height:26px;margin:-13px 0 0 -13px;opacity:0;transition:opacity .18s}
#bcFps .hm::before,#bcFps .hm::after{content:"";position:absolute;left:12px;top:-1px;width:2px;height:28px;background:var(--hc,#fff);transform:rotate(45deg);box-shadow:0 0 2px #000}
#bcFps .hm::after{transform:rotate(-45deg)}#bcFps .hm.show{opacity:1;transition:none}
#bcFps .scope{position:absolute;inset:0;opacity:0;background:radial-gradient(circle at 50% 50%,transparent 0 min(40vw,40vh),#000 calc(min(40vw,40vh) + 2px))}
#bcFps .scope:not([data-optic=scope]){background:none}
#bcFps .scope:not([data-optic=scope])::before,#bcFps .scope:not([data-optic=scope])::after{display:none}
#bcFps .scope[data-optic=dot]::before{display:block;width:4px;height:4px;border-radius:50%;background:#ff5644;box-shadow:0 0 3px #fff8;transform:translate(-50%,-50%)}
#bcFps .scope[data-optic=acog]::before{display:block;width:10px;height:10px;background:none;border-top:2px solid #ff704d;border-left:2px solid #ff704d;transform:translate(-50%,-20%) rotate(45deg)}
#bcFps .scope::before,#bcFps .scope::after{content:"";position:absolute;background:#000c;left:50%;top:50%}
#bcFps .scope::before{width:1px;height:min(80vw,80vh);transform:translate(-50%,-50%)}#bcFps .scope::after{height:1px;width:min(80vw,80vh);transform:translate(-50%,-50%)}
#bcFps .dmg{position:absolute;left:50%;top:50%;width:min(56vw,56vh);height:min(56vw,56vh);margin:calc(min(56vw,56vh) / -2) 0 0 calc(min(56vw,56vh) / -2);border-radius:50%;
  border:6px solid transparent;border-top-color:#ff3a2acc;opacity:0;transform:rotate(var(--a,0rad));transition:opacity .5s}
#bcFps .dmg.show{opacity:1;transition:none}
#bcFps .vit{position:absolute;left:50%;transform:translateX(-50%);top:max(10px,env(safe-area-inset-top));width:min(46vw,220px)}
#bcFps .vit .s{height:7px;border-radius:4px;background:#0b1a2a99;border:1px solid #7fd4ff66;overflow:hidden}#bcFps .vit .s i{display:block;height:100%;width:var(--p,100%);background:linear-gradient(90deg,#5fc8ff,#bff1ff)}
#bcFps .vit .h{display:flex;gap:3px;margin-top:3px}#bcFps .vit .h i{flex:1;height:5px;border-radius:2px;background:#ff5a4a;opacity:.25}#bcFps .vit .h i.on{opacity:1}
#bcFps .vit.low .s{border-color:#ff5a4a;animation:bcFpsBlink .5s infinite alternate}@keyframes bcFpsBlink{to{border-color:#ff5a4a22}}
#bcFps .brief{position:absolute;left:50%;transform:translateX(-50%);top:calc(max(10px,env(safe-area-inset-top)) + 36px);width:max-content;max-width:min(85vw,380px);box-sizing:border-box;padding:5px 10px;border-radius:6px;background:#101821e8;text-align:center}
#bcFps .obj{font-weight:700;font-size:13px;color:#ffe6b0;overflow-wrap:anywhere}
#bcFps .arrival{margin-bottom:3px;color:#fff;font-weight:600;font-size:11px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
#bcFps .ammo{position:absolute;right:max(12px,env(safe-area-inset-right));top:calc(max(10px,env(safe-area-inset-top)) + 2px);text-align:right;max-width:calc(50vw - min(23vw,110px) - 20px)}
#bcFps .ammo b{font-size:20px}#bcFps .ammo span{display:block;font-weight:600;opacity:.85;font-size:11px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
#bcFps .cap{position:absolute;left:0;right:0;top:31%;text-align:center;font:800 clamp(15px,4.4vw,24px)/1.15 system-ui;letter-spacing:.04em;color:#ffd9a0;opacity:0;transition:opacity .4s;padding:0 18px}
#bcFps .cap.show{opacity:1}
@media (prefers-reduced-motion:reduce){
 #bcFps .vit.low .s{animation:none}
 #bcFps .hm,#bcFps .dmg,#bcFps .cap{transition:none}
}`;

export function createFpsHud() {
  const st = document.createElement('style'); st.textContent = CSS; document.head.append(st);
  const el = document.createElement('div'); el.id = 'bcFps'; el.hidden = true; el.setAttribute('data-gm-avoid', '');
  el.innerHTML = `<div class="scope"></div><div class="dmg"></div><div class="xh" data-s="cross"><i class="t"></i><i class="b"></i><i class="l"></i><i class="r"></i><b></b><u></u></div><div class="hm"></div>
<div class="vit"><div class="s"><i></i></div><div class="h">${'<i></i>'.repeat(4)}</div></div><div class="brief"><div class="arrival" hidden></div><div class="obj"></div></div><div class="ammo"><b></b><span></span></div><div class="cap"></div>`;
  document.body.append(el);
  const $ = s => el.querySelector(s), xh = $('.xh'), hm = $('.hm'), scope = $('.scope'), dmg = $('.dmg'), vit = $('.vit'), sh = $('.vit .s i'), hs = [...el.querySelectorAll('.vit .h i')], obj = $('.obj'), arrival = $('.arrival'), ammoB = $('.ammo b'), ammoS = $('.ammo span'), cap = $('.cap');
  let hmT = 0, dmgT = 0, capT = 0, arrivalT = 0, last = {};
  const set = (k, v, f) => { if (last[k] !== v) { last[k] = v; f(v); } };
  return {
    el, show(on) { el.hidden = !on; if (!on) { arrival.hidden = true; arrivalT = 0; } },
    board(shipName, objective) {
      set('o', objective, v => { obj.textContent = v; });
      arrival.textContent = `Aboard the ${shipName}`;
      arrival.hidden = false; arrivalT = 4;
    },
    // per frame: aim state (boarding-gunplay), moving 0..1, camera FOV (deg), vitals { shield, hp, max }, extras
    frame(dt, { aim, moving = 0, fov = 70, shield = 100, hp = 100, nades = 0, objective = '', onTarget = false }) {
      const W = FPS_WEAPONS[aim.id], vh = innerHeight, g = crosshairGapPx(aim, moving, fov, vh);
      set('s', W.cross, v => { xh.dataset.s = v; });
      xh.style.setProperty('--g', g.toFixed(1) + 'px'); xh.classList.toggle('on-target', onTarget);
      const optic = sightOverlay(aim); scope.dataset.optic = optic; scope.style.opacity = optic ? 1 : 0; xh.style.opacity = optic ? 0 : 1;
      if ((hmT -= dt) <= 0) hm.classList.remove('show'); if ((dmgT -= dt) <= 0) dmg.classList.remove('show'); if ((capT -= dt) <= 0) cap.classList.remove('show');
      if (arrivalT > 0 && (arrivalT -= dt) <= 0) arrival.hidden = true;
      sh.parentNode.style.setProperty('--p', Math.max(0, shield).toFixed(0) + '%');
      hs.forEach((h, i) => h.classList.toggle('on', hp > i * 25 + 1)); vit.classList.toggle('low', shield <= 0);
      set('a', `${aim.reload > 0 ? '⟳' : aim.ammo} / ${W.mag}`, v => { ammoB.textContent = v; });
      set('w', `${W.name} · ◉ ${nades}`, v => { ammoS.textContent = v; });
      set('o', objective, v => { obj.textContent = v; });
    },
    hit(kind = 'body') { hm.style.setProperty('--hc', kind === 'kill' ? '#ff4a3a' : kind === 'head' ? '#ffb040' : '#fff'); hm.classList.add('show'); hmT = kind === 'kill' ? .3 : .14; },
    hurt(angle) { dmg.style.setProperty('--a', angle + 'rad'); dmg.classList.add('show'); dmgT = .45; },
    caption(text, t = 2.4) { cap.textContent = text; cap.classList.add('show'); capT = t; },
    dispose() { el.remove(); st.remove(); },
  };
}
