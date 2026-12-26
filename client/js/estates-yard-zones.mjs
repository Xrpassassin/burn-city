export function unpackEstateYard(zones,id){
  const row=zones?.version===1&&Object.hasOwn(zones.plots??{},id)?zones.plots[id]:null;
  if(!row)return null;
  const [x,z,flat]=row,cells=new Map();
  for(let i=0;i<flat.length;i+=3){
    const [x,z,level]=flat.slice(i,i+3);
    cells.set(x+':'+z,{x,z,level});
  }
  return {origin:{x,z},cells};
}
export const SHARED_YARD_LIMIT=64; // Entire save fits the existing 8 KiB JSON body cap.
