// Original limestone and bronze frontage for the existing BURN MART.
// All pieces are static vertex-colour boxes merged into CityLife's existing
// building geometry; the original shop footprint, walls and doorway stay put.
export const MART_FRONTAGE = Object.freeze({
  wall: 0xa9876b, trim: 0x34302c,
  stones: Object.freeze([0xbcad96, 0xc0b29b, 0xb4a58f, 0xb8aa94]),
  base: 0x6e655a, edge: 0xb09f85, lintel: 0xcbbca1,
  bronze: 0x514e42, dark: 0x273438,
});
export const martFrontageEnabled=(query,scene,id)=>scene==='xrpl'&&id==='mart'&&query.get('martfrontage')!=='0';

export function martFrontageBoxes(){
  const p=MART_FRONTAGE, b=[];
  const add=(w,h,d,x,y,z,col)=>b.push([w,h,d,x,y,z,col]);
  // Square-cut stone courses above the existing awning. Keep the 35-mm
  // face relief BEHIND the shared sign's existing -0.08m sign plane.
  const cols=7, rows=4, pitchX=9.76/cols, pitchY=2.32/rows;
  for(let row=0;row<rows;row++)for(let col=0;col<cols;col++){
    add(pitchX-.026,pitchY-.027,.035,-4.88+(col+.5)*pitchX,3.98+(row+.5)*pitchY,-.018,p.stones[(col+row*3+col*row)%p.stones.length]);
  }
  // Plinth and four engaged pilasters on the *solid* wall. None spans
  // the 2.24m clear door between local x=1.48 and 3.72.
  for(const [x,w] of [[-1.71,6.38],[4.31,1.18]]){
    add(w-.055,.55,.08,x,.30,-.045,p.base);
    add(w-.04,.11,.11,x,.625,-.06,p.edge);
  }
  for(const x of [-4.74,1.31,3.89,4.74]){
    add(.24,2.56,.075,x,1.98,-.055,p.edge);
    add(.30,.16,.12,x,.74,-.075,p.lintel);
    add(.30,.18,.12,x,3.34,-.075,p.lintel);
  }
  // Dark bronze storefront mullions over existing solid reflective glazing.
  // Two tones per bay suggest the sky/surroundings without a new reflective
  // shader, texture or transparent sorting problem.
  const mullions=[-4.61,-2.68,-.76,1.17];
  for(let i=0;i<3;i++){
    const a=mullions[i],right=mullions[i+1],x=(a+right)/2,w=right-a-.08;
    add(w,1.65,.018,x,1.68,-.102,0x304448);
    add(w,.52,.018,x,2.77,-.102,i===1?0x4e6061:0x435758);
  }
  for(const x of mullions)add(.062,2.29,.105,x,1.94,-.091,p.bronze);
  add(5.85,.075,.13,-1.72,.81,-.092,p.bronze);
  add(5.85,.075,.13,-1.72,3.06,-.092,p.bronze);
  add(5.85,.073,.09,-1.72,2.52,-.103,p.bronze);
  add(5.91,.10,.16,-1.72,.746,-.09,p.lintel);
  // A substantial stone head over the unchanged door and a narrow dark
  // bronze fascia at awning height. High enough for the established lintel.
  add(2.55,.18,.12,2.6,3.23,-.077,p.lintel);
  add(2.38,.07,.09,2.6,3.105,-.07,p.edge);
  add(10.55,.105,.15,0,3.77,-1.48,p.bronze);
  for(const x of [-4.2,-2.8,-1.4,0,1.4,2.8,4.2])
    add(.026,.078,.018,x,3.77,-1.55,0x898070);
  // Stepped lintel/cornice reads as masonry at a distance; remains within
  // the old roof silhouette and existing awning's horizontal envelope.
  add(9.89,.10,.15,0,6.11,-.07,p.edge);
  add(10.23,.105,.19,0,6.25,-.078,p.lintel);
  add(10.5,.08,.22,0,6.36,-.09,p.stones[1]);
  return b;
}
