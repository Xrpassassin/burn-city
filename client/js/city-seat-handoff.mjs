// Render-only timing for an original in-game vehicle transition.
const U = t => Math.max(0, Math.min(1, t));
const S = t => { t=U(t); return t*t*(3-2*t); };
export const SEAT_HANDOFF_SECONDS = 1.35;
// Skip neither the door-open nor the step-out beat on a stuttering phone.
export function advanceCitySeat(seconds, wallDelta) {
 return Math.min(SEAT_HANDOFF_SECONDS, seconds+Math.max(0,Math.min(.16,wallDelta)));
}
export function citySeatPose(seconds) {
 const t=U(seconds/SEAT_HANDOFF_SECONDS);
 return { door:S(t/.23)*(1-S((t-.77)/.23)), exit:S((t-.19)/.45),
   stumble: Math.sin(Math.PI*S((t-.3)/.41)), seat:S((t-.52)/.46), done:t>=1 };
}
