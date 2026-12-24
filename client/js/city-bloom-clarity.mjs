// Daylight halo cutoff for public XRPL city only. Ordinary lit surfaces are
// not lamps. Keep night, bloom radius/strength, exposure, fog, material colors,
// existing lighting and renderer precision untouched. The high-pass operates
// on scene-linear luminance; the modest upper cutoff preserves quiet-blue
// rail core visibility in both half-float and byte targets.
const smooth=(a,b,v)=>{const x=Math.max(0,Math.min(1,(v-a)/(b-a)));return x*x*(3-2*x);};
export function cityBloomClarityEnabled(query,planet){
 return !planet&&query.get('cityclarity')!=='0'&&!query.has('graphicslab');
}
export function cityBloomThreshold(day,publicCity=true){
 if(!publicCity||!Number.isFinite(day))return .5;
 return .5+.06*smooth(.08,.32,day)+.04*smooth(.32,.90,day);
}
