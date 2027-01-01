// Optional finish for the existing Blacktide bar. Pieces remain within
// the original boxes/barrel silhouettes; no navigation/physics changes.
export function emberDeckBarEnabled(query, city){
  return city==='xrpl'&&query.get('embervista')==='1'&&query.get('emberharbor')==='1'&&query.get('emberdeckbar')==='1';
}
export const BAR_FINISH = Object.freeze({ wood:0x796047, trim:0x403b36 });
// Each bay is inset between narrow timber frames. All boxes fit inside
// the original 1.35m ×1.05m ×10m counter; the top is still 1.6 ×.13 ×10.2.
export function deckCounterParts(){
  const parts=[
    [1.19,.86,9.84,0,.525,0,'wood'],
    [1.35,.14,10,0,.07,0,'trim'],
    [1.35,.13,10,0,.985,0,'wood'],
    [1.6,.13,10.2,0,1.1,0,'trim'],
  ];
  for(const side of [-1,1]){
    for(let i=0;i<8;i++){
      const z=-4.375+i*1.25;
      parts.push([.064,.63,1.11,side*.627,.525,z,'wood']);
    }
    for(let i=0;i<=8;i++){
      const z=-4.95+i*9.9/8;
      parts.push([.1,.79,.09,side*.625,.53,z,'trim']);
    }
  }
  for(const z of [-4.96,4.96])parts.push([1.35,.78,.08,0,.53,z,'wood']);
  return parts;
}
// Real barrel proportions: curved profile built from low-sided rings with
// two dark iron bands and a wooden seat cap. Barrel height/radius unchanged.
export const BARREL_PROFILE=Object.freeze([
  [.5,0],[.53,.1],[.58,.43],[.56,.65],[.5,.88],
].map(Object.freeze));
export const BARREL_BANDS=Object.freeze([
  [.1,.54],[.68,.55],
].map(Object.freeze));
