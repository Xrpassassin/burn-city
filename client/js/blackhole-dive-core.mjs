// Black-hole dive: pure maths + state machine (no three.js, no DOM). Used by client/js/blackhole-dive.mjs.
// Real Schwarzschild relations, mapped onto the City's token singularities:
// - the rendered black sphere (radius R from blackhole-radius.mjs) is the hole's SHADOW as seen from far away, which for a
//   Schwarzschild hole is (3·sqrt 3 / 2)·rs ≈ 2.598·rs. So the game's event horizon is rs = R / 2.598 (BURN: ≈ 18.4 of 47.8).
// - a static observer at radius r ages at dτ/dt = sqrt(1 − rs/r) relative to the far-away City (gravitational time dilation).
// - shadow half-angle seen from r (Synge 1966): sin α = (3·sqrt 3/2)(rs/r)·sqrt(1 − rs/r), α > 90° inside the photon sphere (1.5 rs).
// - light from far away reaches that observer blue-shifted by 1 / sqrt(1 − rs/r).
// - weak-field deflection 2·rs/b and the Einstein ring θE = sqrt(2·rs/D) for a source at infinity.
// Inside the horizon a distant clock is undefined (infinite); the game caps the ratio at 1/TAU_FLOOR so the payoff stays a number.

export const SHADOW_K = 3 * Math.sqrt(3) / 2;          // 2.598: shadow radius / rs
// Up close only (Derrik, Dec 3 2026: the effects were "way too much" around the city): nothing happens until the pilot is
// within 1.35 R of the centre (0.35 R outside the black sphere; BURN ≈ 17 units off its surface, ≈ 3.5 rs), then every effect
// ramps in over RAMP_K·R and is at full strength from 1.1 R in. Ordinary city play / flying past never reaches it.
export const APPROACH_K = 1.35;                         // effects start (lens strength 0) here
export const LEAVE_K = 1.45;                            // hysteresis so the effect doesn't flicker at the edge
export const RAMP_K = 0.25;                             // fade-in band: 0 at 1.35 R → full at 1.1 R
export const TAU_FLOOR = 0.005;                         // max 200× city time per second of yours (game cap at the horizon)
export const HORIZON_S = 3.2;                           // spaghettification tunnel after crossing
export const RETURN_S = 2.4;                            // white-hole burst back to the present
export const REARM_S = 4;                               // after coming home, the horizon can't be crossed again for 4 s
export const PAST_LEAD_DAYS = 14;                       // arrive two weeks before the token was born
export const MAX_WARP = 3;                              // the outside world animates at most 3× faster on screen (HUD keeps the real ratio)
export const MAX_BLUE = 2.5;                            // cap on the on-screen blue-shift tint (real value is 1/τ)

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

export const horizonRadius = R => (Number.isFinite(R) && R > 0 ? R / SHADOW_K : 0);
export function dilation(r, rs) {                       // dτ/dt for a static observer; 0 at/inside the horizon
  if (!(rs > 0)) return 1;
  if (!(r > rs)) return 0;
  return Math.sqrt(1 - rs / r);
}
export const blueshift = (r, rs) => { const d = dilation(r, rs); return d > 0 ? 1 / d : Infinity; };
export const cityRate = tau => 1 / Math.max(TAU_FLOOR, Number.isFinite(tau) ? tau : 0);
export const timeWarp = tau => clamp(cityRate(tau), 1, MAX_WARP);
export function shadowAngle(r, rs) {                    // apparent half-angle of the black shadow, radians (π inside the horizon)
  if (!(rs > 0)) return 0;
  if (!(r > rs)) return Math.PI;
  const s = Math.min(1, SHADOW_K * (rs / r) * Math.sqrt(1 - rs / r));
  return r >= 1.5 * rs ? Math.asin(s) : Math.PI - Math.asin(s);
}
export const einsteinAngle = (D, rs) => (D > 0 && rs > 0 ? Math.sqrt(2 * rs / D) : 0);
export const deflection = (b, rs) => (b > 0 ? Math.min(Math.PI, 2 * rs / b) : Math.PI);
// Keplerian orbital speed (fraction of c, measured by a static observer) and the innermost stable orbit, used by the disk shader.
export const ISCO_RS = 3;
export const orbitBeta = r_rs => (r_rs > 1 ? Math.min(0.99, Math.sqrt(0.5 / (r_rs - 1))) : 0.99);
// Gentle optional drift toward the centre (units/s). Not gravity, just a nudge so hovering feels unstable.
export const driftSpeed = (r, rs) => (rs > 0 && r > rs ? Math.min(5, 4 * (rs / r) ** 2) : 0);

export function fmtClock(sec) {                         // 00:12.4 / 3:05:09
  const s = Math.max(0, sec || 0);
  if (s >= 3600) { const h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60, x = Math.floor(s % 60); return `${h}:${String(m).padStart(2, '0')}:${String(x).padStart(2, '0')}`; }
  const m = Math.floor(s / 60), x = s - m * 60;
  return `${String(m).padStart(2, '0')}:${x.toFixed(1).padStart(4, '0')}`;
}
export function fmtSpan(sec) {                          // "3 h 27 m", "4 m 05 s", "12.0 s", "2 d 4 h"
  const s = Math.max(0, sec || 0);
  if (s < 60) return `${s.toFixed(1)} s`;
  if (s < 3600) return `${Math.floor(s / 60)} m ${String(Math.floor(s % 60)).padStart(2, '0')} s`;
  if (s < 86400) return `${Math.floor(s / 3600)} h ${String(Math.floor(s / 60) % 60).padStart(2, '0')} m`;
  return `${Math.floor(s / 86400)} d ${Math.floor(s / 3600) % 24} h`;
}
// Which day of history.js to arrive on: two weeks before the token's launch (clamped to the record).
export function pastDay(H, token) {
  if (!H || !(H.n > 0)) return 0;
  const h = H.tok && H.tok[token];
  const l = h && Number.isFinite(h.l) ? h.l : 0;
  return clamp(l - PAST_LEAD_DAYS, 0, H.n - 1);
}

// ---- state machine: idle → approach → horizon → past → return → approach (re-armed after REARM_S) ----
// step(s, inp) is pure: it returns the next state plus the events the shell acts on.
// inp: { dt, eligible, token, R, dist, pastOpen, escape, pastFailed }
export function initial() { return { phase: 'idle', token: null, R: 0, rs: 0, r: Infinity, tau: 1, t: 0, proper: 0, city: 0, rearm: 0, payoff: null }; }
export function step(prev, inp = {}) {
  const s = { ...prev }, ev = [];
  const dt = clamp(Number.isFinite(inp.dt) ? inp.dt : 0, 0, 0.25);
  s.t += dt; s.rearm = Math.max(0, s.rearm - dt);
  const tick = tau => { s.tau = tau; s.proper += dt; s.city += dt * cityRate(tau); };
  const near = inp.eligible && inp.R > 0 && Number.isFinite(inp.dist);
  switch (s.phase) {
    case 'idle':
      if (near && inp.dist < APPROACH_K * inp.R) {
        Object.assign(s, { phase: 'approach', token: inp.token, R: inp.R, rs: horizonRadius(inp.R), t: 0, proper: 0, city: 0, payoff: null });
        ev.push('approach');
      }
      break;
    case 'approach': {
      if (!near || inp.token !== s.token || inp.dist > LEAVE_K * inp.R) { Object.assign(s, { phase: 'idle', tau: 1, r: Infinity }); ev.push('leave'); break; }
      s.R = inp.R; s.rs = horizonRadius(inp.R); s.r = inp.dist;
      if (inp.dist <= s.rs && s.rearm <= 0) { s.phase = 'horizon'; s.t = 0; s.horizonS = Number.isFinite(inp.horizonS) ? clamp(inp.horizonS,HORIZON_S,6.2) : HORIZON_S; tick(0); ev.push('cross'); break; }
      tick(Math.max(dilation(inp.dist, s.rs), inp.dist <= s.rs ? TAU_FLOOR : 0));
      break; }
    case 'horizon':
      tick(0);
      if (s.t >= (s.horizonS || HORIZON_S)) { s.phase = 'past'; s.t = 0; ev.push('enterPast'); }
      break;
    case 'past':
      tick(0);
      if (inp.pastFailed || inp.escape || (s.t > 1 && inp.pastOpen === false)) { s.phase = 'return'; s.t = 0; ev.push('leavePast'); }
      break;
    case 'return':
      tick(dilation(4 * s.rs, s.rs));
      if (s.t >= RETURN_S) {
        s.payoff = { proper: s.proper, city: s.city, gained: Math.max(0, s.city - s.proper) };
        Object.assign(s, { phase: 'approach', t: 0, proper: 0, city: 0, rearm: REARM_S, r: Infinity });
        ev.push('home');
      }
      break;
  }
  return { s, ev };
}
export const rampK = (dist, R) => (R > 0 && Number.isFinite(dist) ? clamp((APPROACH_K * R - dist) / (RAMP_K * R), 0, 1) : 0);
// Visual knobs for the shell, all 0..1 except warp: lens strength, tunnel strength, fade (black), flash (white).
export function visuals(s, inp = {}) {
  // k: 0..1 close-up ramp; warp/fx (tauFx: τ blended toward 1, for music/drone) scale with it so nothing pops in.
  const out = { lens: 0, tunnel: 0, fade: 0, flash: 0, warp: 1, hud: false, k: 0, tauFx: 1 };
  if (s.phase === 'approach') {
    const R = s.R || 1, k = rampK(inp.dist ?? s.r, R);
    out.k = k; out.lens = k; out.warp = 1 + (timeWarp(s.tau) - 1) * k; out.tauFx = 1 - (1 - s.tau) * k; out.hud = k > 0;
  } else if (s.phase === 'horizon') {
    const k = s.t / (s.horizonS || HORIZON_S);
    out.k = 1; out.tauFx = .02; out.lens = 1; out.tunnel = clamp(k * 2.2, 0, 1); out.fade = clamp((k - 0.72) / 0.28, 0, 1); out.warp = MAX_WARP; out.hud = true;
  } else if (s.phase === 'return') {
    const k = s.t / RETURN_S;
    out.flash = k < 0.35 ? clamp(k / 0.12, 0, 1) : clamp(1 - (k - 0.35) / 0.65, 0, 1);
    out.lens = k > 0.35 ? 1 : 0; out.hud = true; out.k = 1;
  }
  return out;
}
