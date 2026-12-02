export const MOONWALK = Object.freeze({ id: 'moonwalk', item: 'emote_moonwalk', label: 'Moonwalk', drops: 500000, duration: 6, speed: .9 });

// One foot slides flat while the other lifts at the heel. Roles exchange each half-cycle.
export function moonwalkPose(time) {
  const phase = ((time % .9) + .9) % .9 / .9;
  const left = Math.cos(phase * Math.PI * 2);
  return { left: left * .22, right: -left * .22,
    leftHeel: Math.max(0, left) * .32, rightHeel: Math.max(0, -left) * .32 };
}
