// A scripted launch cutscene, not a flight or projectile simulation.
export const LAUNCH_WARNING_SECONDS = 2.5;
export const LAUNCH_INTERCEPT_SECONDS = 3.25;
export function airportInterception({ city, wanted }) {
  return city === 'xrpl' && wanted === true;
}
export function airportInterceptionFrame(seconds) {
  const u = Math.max(0, Math.min(1, seconds / LAUNCH_INTERCEPT_SECONDS));
  return { lift: u * (2 - u) * 35, warned: seconds < LAUNCH_WARNING_SECONDS,
    hit: seconds >= LAUNCH_WARNING_SECONDS, done: seconds >= LAUNCH_INTERCEPT_SECONDS };
}
