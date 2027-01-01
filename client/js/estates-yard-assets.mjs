// The footprint is in 1 m cells; the other dimensions are physical metres.
// Placement, previews and eventual colliders share this one catalog.
const piece=(label,asset,w,d,h,shape='fit')=>Object.freeze({label,asset,w,d,h,shape});
const catalog=Object.freeze({
  block:piece('Grass block','block-grass',1,1,1,'modular'),
  brick:piece('Brick block','brick',1,1,1,'modular'),
  ramp:piece('Ramp','platform-ramp',1,1,.5,'modular'),
  crate:piece('Crate','crate',1,1,.72),
  hedge:piece('Hedge','hedge',2,1,.93),
  planter:piece('Planter','pot',1,1,.54),
  bench:piece('Bench',null,2,1,.82),
  fence:piece('Fence','fence-low',2,1,.85,'span'),
  path:piece('Stone path','path-tile',1,1,.08,'span'),
  'garden-table':piece('Garden table','table-coffee-square',2,2,.73),
});

export function yardPiece(kind) {
  return typeof kind==='string'&&Object.hasOwn(catalog,kind)?catalog[kind]:null;
}
export const YARD_PIECE_IDS=Object.freeze(Object.keys(catalog));

export function yardPieceFootprint(kind,rotation) {
  const item=yardPiece(kind);
  if(!item||![0,90,180,270].includes(rotation))return null;
  return rotation%180===0?[item.w,item.d]:[item.d,item.w];
}

// Cached kit meshes are already X/Z centered and sit on y=0. Keep natural
// proportions for furniture; only grid-joining pieces get exact dimensions.
export function fitYardPiece(kind,bbox) {
  const spec=yardPiece(kind);
  if(!spec||!Array.isArray(bbox?.size)||bbox.size.length!==3||
     !bbox.size.every(n=>Number.isFinite(n)&&n>0))return null;
  const [x,y,z]=bbox.size;
  if(spec.shape==='modular')return [spec.w/x,spec.h/y,spec.d/z];
  const pad=.10;
  const max=[(spec.w-pad)/x,spec.h/y,(spec.d-pad)/z];
  const uniform=Math.min(...max);
  if(spec.shape==='span')return [max[0],uniform,kind==='path'?max[2]:uniform];
  return [uniform,uniform,uniform];
}

export function yardPiecePose({kind,x,z,rotation}={},origin) {
  const footprint=yardPieceFootprint(kind,rotation);
  if(!footprint||!Number.isSafeInteger(x)||!Number.isSafeInteger(z)||
     !Number.isFinite(origin?.x)||!Number.isFinite(origin?.z))return null;
  return {x:origin.x+x+footprint[0]/2,z:origin.z+z+footprint[1]/2,yaw:rotation*Math.PI/180};
}
