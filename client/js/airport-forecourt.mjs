// One-way terminal circulation and pedestrian crossing geometry, in world metres.
export const FORECOURT = Object.freeze({
  entranceZ:-335, joinZ:-509, curbZ:-522, eastX:77, westX:-77,
  crossings:Object.freeze([-42,42]), pickup:Object.freeze([-61,-24,0,24,61]),
  bollards:Object.freeze([-72,-61,-52,-32,-22,-11,11,22,32,52,61,72]),
});
export function terminalTrip(stop) {
  const {entranceZ,joinZ,curbZ,eastX,westX,pickup} = FORECOURT;
  if (!pickup.includes(stop)) throw new RangeError('unknown terminal stop');
  return {stopAt:4, path:[[3,entranceZ],[3,joinZ-2],[eastX,joinZ-2],
    [eastX,curbZ-3],[stop,curbZ-3],[westX,curbZ-3],[westX,joinZ+2],
    [-3,joinZ+2],[-3,entranceZ]]};
}
export function yieldsAtCrossing(car, headingX, walker, laneZ) {
  if (!walker || !Number.isFinite(walker.y) || walker.y > 2.2 ||
      Math.abs(car.z - laneZ) > 1.2 || Math.abs(walker.z - laneZ) > 4.3 || Math.abs(headingX) < .8) return false;
  return FORECOURT.crossings.some(x => {
    const ahead = (x - car.x) * Math.sign(headingX);
    return ahead > 1 && ahead < 8 && Math.abs(walker.x - x) < 2.25;
  });
}
