// Shared local-space shell for public walk-in shops. +Z is the street/door side.
// Values are [width, height, depth, centerX, centerY, centerZ].
export const SHOP_WALLS = Object.freeze([
  [.32,4.5,7,-4.34,2.25,0], [.32,4.5,7,4.34,2.25,0],
  [8.36,4.5,.32,0,2.25,-3.34],
  [2.97,4.5,.32,-2.695,2.25,3.34], [2.97,4.5,.32,2.695,2.25,3.34],
  [2.42,1.45,.32,0,3.775,3.34],
  [9.55,.28,7.55,0,4.5,0]
]);
export const SHOP_FURNITURE = Object.freeze([
  [4.1,1.06,.76,0,.53,-2.2], [.55,1.65,3.4,-3.77,.825,-.48], [.55,1.65,3.4,3.77,.825,-.48]
]);

const RADIUS=.39, BODY_H=1.82;
const shops = new Map();
export function localShopPoint(shop,p) {
  const x=p.x-shop.x,z=p.z-shop.z;
  return { x:x*shop.c-z*shop.s, y:p.y-shop.y, z:x*shop.s+z*shop.c };
}
export function worldShopPoint(shop,x,y,z) {
  return { x:shop.x+x*shop.c+z*shop.s, y:shop.y+y, z:shop.z-x*shop.s+z*shop.c };
}
export function registerWalkInShop(id,position,yaw,{walls=SHOP_WALLS,furniture=SHOP_FURNITURE}={}) {
  const shop={ x:position.x, y:position.y, z:position.z, c:Math.cos(yaw), s:Math.sin(yaw),
    solids:[...walls,...furniture], ceiling:walls.slice(-2) };
  shops.set(id,shop); return shop;
}
export const insideShop = (shop,p) => {
  const q=localShopPoint(shop,p);
  return Math.abs(q.x)<4.1 && q.z>-3.12 && q.z<3.1 && q.y>-.4 && q.y<2.8;
};
export const atShopCounter = (shop,p) => {
  const q=localShopPoint(shop,p);
  return Math.abs(q.x)<2.25 && q.z>-1.82 && q.z<.3 && Math.abs(q.y)<.45;
};
const near = (s,p,r) => Math.abs(s.x-p.x)<r && Math.abs(s.z-p.z)<r;
const overlap = (shop,p,y) => shop.solids.some(([w,h,d,x,cy,z]) => Math.abs(p.x-x)<w/2+RADIUS && Math.abs(p.z-z)<d/2+RADIUS && y<cy+h/2 && y+BODY_H>cy-h/2);
export function stopAtShopWalls(pos,prev,vel) {
  for (const shop of shops.values()) {
    if (!near(shop,pos,10) && !near(shop,prev,10)) continue;
    const a=localShopPoint(shop,prev), b=localShopPoint(shop,pos);
    const dx=b.x-a.x,dz=b.z-a.z;
    let steps=Math.max(1,Math.ceil(Math.max(Math.abs(dx),Math.abs(dz))/.2));
    if (steps>80) continue; // explicit external teleports aren't walking steps
    const pt={...a};
    let hit=false;
    for (let i=1;i<=steps;i++) {
      const y=a.y+(b.y-a.y)*i/steps;
      pt.x+=dx/steps;
      if(overlap(shop,pt,y)) { pt.x-=dx/steps; hit=true; }
      pt.z+=dz/steps;
      if(overlap(shop,pt,y)) { pt.z-=dz/steps; hit=true; }
    }
    if (hit) {
      const w=worldShopPoint(shop,pt.x,b.y,pt.z); pos.x=w.x; pos.z=w.z;
      // Ordinary walking re-evaluates direction every frame. Stop retained jet/web momentum at walls.
      if(vel) { vel.x=0; vel.z=0; }
    }
    // Block an upward jet/jump through a roof or door lintel without making the roof a climbing surface.
    if(b.y>a.y) for (const [w,h,d,x,cy,z] of shop.ceiling) {
      const underside=cy-h/2;
      if(Math.abs(pt.x-x)<w/2+RADIUS && Math.abs(pt.z-z)<d/2+RADIUS && a.y+BODY_H<=underside && b.y+BODY_H>underside) {
        pos.y=Math.min(pos.y,shop.y+underside-BODY_H-.02);
        if(vel?.y>0) vel.y=0;
      }
    }
  }
}
function crossBox(a,b,[w,h,d,x,y,z]) {
  let lo=0,hi=1;
  for (const [k,middle,half] of [['x',x,w/2],['y',y,h/2],['z',z,d/2]]) {
    const delta=b[k]-a[k], min=middle-half-.11, max=middle+half+.11;
    if(Math.abs(delta)<1e-8) { if(a[k]<min||a[k]>max)return 1; continue; }
    const L=(min-a[k])/delta,U=(max-a[k])/delta;
    lo=Math.max(lo,Math.min(L,U)); hi=Math.min(hi,Math.max(L,U));
    if(lo>hi)return 1;
  }
  return lo;
}
export function guardShopCamera(player,want) {
  for (const shop of shops.values()) {
    if (!near(shop,player,18) && !near(shop,want,18)) continue;
    const a=localShopPoint(shop,player); a.y+=1.63;
    const b=localShopPoint(shop,want);
    let t=1;
    for(const box of shop.solids)t=Math.min(t,crossBox(a,b,box));
    if(t===1)continue;
    t=Math.max(0,t-.035);
    const p=worldShopPoint(shop,a.x+(b.x-a.x)*t,a.y+(b.y-a.y)*t,a.z+(b.z-a.z)*t);
    want.x=p.x; want.y=p.y; want.z=p.z;
  }
  return want;
}
