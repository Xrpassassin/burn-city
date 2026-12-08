// Compact City presence contract. Never broadcast wallet IDs, chicken IDs, names,
// purchase history, skills or payment data. Flocks are cosmetic.
export const MAX_FOLLOWERS = 4;
export const FEED_MS = 2300;
export const FEED_COOLDOWN_MS = 4500;
export const BIRD_FINISHES = Object.freeze(['natural','midnight','copper','ember']);
export const BIRD_ID = /^RC[A-F0-9]{24}$/;
export function flockRequest(value) {
  if (!Array.isArray(value) || value.length !== 2 || ![1,MAX_FOLLOWERS].includes(value[0]) ||
      typeof value[1] !== 'string' || (value[1] !== '' && !BIRD_ID.test(value[1]))) return null;
  if(value[0]===1&&!value[1])return null;
  return value;
}
export function flockColors(rows) {
  return Array.isArray(rows) ? rows.slice(0,MAX_FOLLOWERS).map(row=>Math.max(0,BIRD_FINISHES.indexOf(row.finish))) : [];
}
export function cityFlockColors(value) {
  return Array.isArray(value) ? value.slice(0,MAX_FOLLOWERS).filter(n=>Number.isInteger(n)&&n>=0&&n<BIRD_FINISHES.length) : [];
}
