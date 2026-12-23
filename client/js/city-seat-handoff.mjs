// Render-only timing for an original in-game vehicle transition.
const U = t => Math.max(0, Math.min(1, t));
const S = t => { t=U(t); return t*t*(3-2*t); };
export const SEAT_HANDOFF_SECONDS = 1.35;
// The NPC is visibly out of the open door at this beat. Preserve it once if
// a stalled renderer crosses it, but let the next frame catch up to wall time.
const HANDOFF_BEAT = .75;
export function advanceCitySeat(seconds, wallDelta) {
 const next=Math.min(SEAT_HANDOFF_SECONDS,seconds+Math.max(0,wallDelta));
 return seconds<HANDOFF_BEAT&&next>=HANDOFF_BEAT?HANDOFF_BEAT:next;
}
export function citySeatPose(seconds) {
 const t=U(seconds/SEAT_HANDOFF_SECONDS);
 return { door:S(t/.23)*(1-S((t-.77)/.23)), exit:S((t-.19)/.45),
   stumble: Math.sin(Math.PI*S((t-.3)/.41)), seat:S((t-.52)/.46), done:t>=1 };
}
