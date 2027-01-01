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

const freezeBoxes = boxes=>Object.freeze(boxes.map(box=>Object.freeze(box)));
export const MAIN_STREET_WALLS = freezeBoxes([
    [.3,6.4,9,-5.05,3.2,4.5],[.3,6.4,9,5.05,3.2,4.5],[9.8,6.4,.3,0,3.2,8.85],
    [6.38,6.4,.3,-1.71,3.2,.15],[1.18,6.4,.3,4.31,3.2,.15],
    [2.24,3.5,.3,2.6,4.65,.15],[10.6,.5,9.2,0,6.6,4.5]
  ]);
const mainStreetFixtures = {
    mart: [[1,1.65,3.4,-3.7,.825,5.2],[.85,1.4,2.6,-.8,.7,5.65],[2.8,1.05,.8,1.9,.525,7.4]],
    smoke: [[.65,1.65,3.5,-4.16,.825,5.2],[3.05,1.05,.9,.7,.525,7.55]],
    disp: [[.75,1.55,3.35,-4.03,.775,5.2],[3.3,1.08,.94,1.2,.54,7.4]],
    coffee: [[1.1,.72,1.16,-2.5,.36,4],[1.1,.72,1.16,-2.6,.36,6.1],[3.25,1.1,.85,1.4,.55,7.4]],
    arcade: [[.82,1.66,.8,-3.85,.83,3.45],[.82,1.66,.8,-3.85,.83,4.75],[.82,1.66,.8,-3.85,.83,6.05],[.82,1.66,.8,-3.85,.83,7.35]]
  };
export const MAIN_STREET_FIXTURES=Object.freeze(Object.fromEntries(Object.entries(mainStreetFixtures).map(([id,boxes])=>[id,freezeBoxes(boxes)])));
const RADIUS=.39, BODY_H=1.82;
const shops = new Map();
export function localShopPoint(shop,p) {
  const x=p.x-shop.x,z=p.z-shop.z;
  return { x:x*shop.c-z*shop.s, y:p.y-shop.y, z:x*shop.s+z*shop.c };
}
export function worldShopPoint(shop,x,y,z) {
  return { x:shop.x+x*shop.c+z*shop.s, y:shop.y+y, z:shop.z-x*shop.s+z*shop.c };
}
// Pure constructor: the room can use the same shell and interior without the client registry.
export function makeWalkInShop(position,yaw,{walls=SHOP_WALLS,furniture=SHOP_FURNITURE}={}) {
  return {x:position.x,y:position.y,z:position.z,c:Math.cos(yaw),s:Math.sin(yaw),
    solids:[...walls,...furniture],ceiling:walls.slice(-2)};
}
export function registerWalkInShop(id,position,yaw,details) {
  const shop=makeWalkInShop(position,yaw,details);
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
function crossBox(a,b,[w,h,d,x,y,z],pad=.11,miss=1) {
  let lo=0,hi=1;
  for (const [k,middle,half] of [['x',x,w/2],['y',y,h/2],['z',z,d/2]]) {
    const delta=b[k]-a[k], min=middle-half-pad, max=middle+half+pad;
    if(Math.abs(delta)<1e-8) { if(a[k]<min||a[k]>max)return miss; continue; }
    const L=(min-a[k])/delta,U=(max-a[k])/delta;
    lo=Math.max(lo,Math.min(L,U)); hi=Math.min(hi,Math.max(L,U));
    if(lo>hi)return miss;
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

// Endpoints are world-space points at the needed height, not foot positions.
// Work in shop space so a diagonal storefront never gets a fake wall across
// its open door. Server callers must use server-owned shop placements.
export function shopOccludes(shop,from,to) {
  const a=localShopPoint(shop,from), b=localShopPoint(shop,to);
  return shop.solids.some(box=>crossBox(a,b,box,0,Infinity)!==Infinity);
}
