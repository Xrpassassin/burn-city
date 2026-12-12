// BURN City fictional gameplay only. The public preview is disabled unless the room advertises it.
export const POST = Object.freeze({ id:'plaza-patrol', name:'Marshal Vale', x:4, y:0, z:54, range:12 });
export const HEALTH = 100;
export const SHIELD = 50;
export const DURATION = 60000;
// Index zero is passive. Only completed, eligible strikes raise a participant's heat.
export const HEAT_INTERVAL = Object.freeze([0,6500,5000,3500]);
export const MAX_HEAT = HEAT_INTERVAL.length - 1;
export const PERIMETER = 22;
