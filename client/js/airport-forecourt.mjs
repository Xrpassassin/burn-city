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

// Paint-only improvement to the existing west car park. Dimensions in metres;
// this describes spaces and circulation marks, not a new road graph, reserved
// inventory, traffic spawn or secured parking facility.
export const AIRPORT_PARKING_LOT = Object.freeze({x:-170,z:-480,w:120,d:60});
export const airportLotPaintEnabled=query=>query.get('airportlot')!=='0';
export function airportLotPaint(){
  const {x,z,w,d}=AIRPORT_PARKING_LOT;
  const rows=[],aisles=[],quads=[];
  // Scene-linear weathered paint: stay below the normal city bright-pass
  // threshold without touching the shared runway material or global bloom.
  const offWhite=[.29,.29,.27],amber=[.31,.22,.06],arrowCol=[.34,.34,.30];
  const quad=(points,color)=>quads.push({points,color});
  const rect=(x0,z0,x1,z1,color)=>quad([[x0,z0],[x1,z0],[x1,z1],[x0,z1]],color);
  const left=x-w/2+9,right=left+36*2.8;
  // Six rows of real-scale perpendicular bays, paired around 7.2m aisles.
  for(let i=0;i<3;i++){
    const a=z-d/2+3+i*18.8,b=a+5.4,c=b+7.2,e=c+5.4;
    rows.push([a,b],[c,e]);aisles.push([b,c]);
    for(const [a0,b0,back] of [[a,b,a],[c,e,e]]){
      for(let j=0;j<=36;j++){const X=left+j*2.8;rect(X-.055,a0,X+.055,b0,offWhite);}
      rect(left,back-.055,right,back+.055,offWhite);
    }
    // Opposing directional hints in each open aisle; all are paint only.
    const Z=(b+c)/2;
    for(const [X,dir,offset] of [[left+22,1,-1.55],[right-22,-1,1.55]]){
      const zz=Z+offset,tip=X+dir*2.1,base=X+dir*.55;
      rect(Math.min(X-dir*1.8,base),zz-.13,Math.max(X-dir*1.8,base),zz+.13,arrowCol);
      quad([[base,zz-.60],[tip,zz-.03],[tip,zz+.03],[base,zz+.60]],arrowCol);
    }
  }
  // A protected-looking walking stripe inside the lot's eastern edge, not a
  // new connection outside the existing paved footprint. Three short marked
  // crossings pass through the open aisles; dark gaps leave clear circulation.
  const walkL=right+1.5,walkR=walkL+2;
  for(const [a,b] of rows){
    rect(walkL-.06,a,walkL+.06,b,amber);
    rect(walkR-.06,a,walkR+.06,b,amber);
  }
  for(const [a,b] of aisles)for(let zz=a+.45;zz+.27<b-.15;zz+=.76)rect(walkL,zz,walkR,zz+.27,offWhite);
  return {rows,aisles,quads,stalls:36*rows.length,walk:[walkL,walkR]};
}
