// Architectural fit-outs for the existing public storefronts, not new shops,
// inventory or payment surfaces. Dimensions in metres relative to each door.
// A fixture's collision hull is also the source for its visible dimensions.
const palettes={
  mart:{wall:0xdad8ca,tile:0x989994,secondary:0x8a9194,trim:0x34464a,accent:0xc75537,name:'PANTRY  /  CHILLED'},
  smoke:{wall:0xb9a491,tile:0x746559,secondary:0x715c4a,trim:0x3d2623,accent:0xbb8051,name:'EMBER  /  COUNTER'},
  disp:{wall:0xd7d5bf,tile:0x909881,secondary:0x7b8a76,trim:0x34483c,accent:0xbc9560,name:'GREEN FLAME  /  RECEPTION'},
  coffee:{wall:0xddc3a0,tile:0x97745b,secondary:0x86654b,trim:0x573624,accent:0xb76746,name:'HOT BEANS  /  ORDER HERE'},
  arcade:{wall:0x7f8a9e,tile:0x545466,secondary:0x4a485b,trim:0x2e273b,accent:0x47677f,name:'PIXEL ARCADE  /  HIGH SCORES'},
};
export const shopPalette = id => palettes[id];

export function shopFloor(box,{x=0,z,w,d,tile,secondary,planks=false,elevation=.036}) {
  const parts=[box(w,.11,d,x,elevation-.055,z,0x443e37)];
  const cols=planks?12:9, rows=planks?4:8;
  const sx=w/cols, sz=d/rows, shades=[tile,secondary,tile,tile,secondary];
  for(let j=0;j<rows;j++) for(let i=0;i<cols;i++){
    const stagger=planks && j%2===1, step=stagger?sx/2:0;
    const a=Math.max(0,i*sx-step), b=Math.min(w,(i+1)*sx-step);
    parts.push(box(b-a-.018,.025,sz-.018,x+(a+b)/2-w/2,elevation+.01,z+(j+.5)*sz-d/2,shades[(i*3+j*2+i*j)%5]));
    if(stagger&&i===cols-1)parts.push(box(step-.018,.025,sz-.018,x+w/2-step/2,elevation+.01,z+(j+.5)*sz-d/2,tile));
  }
  return parts;
}

export function streetShopInterior(id,fixtures,{box,cyl}) {
  const p=palettes[id], b=[], stock=[0x8fb49a,0xdfb454,0xd67c5b,0x6d89a1,0xb3a38f];
  const add=(...args)=>b.push(box(...args));
  const turn=(...args)=>b.push(cyl(...args));
  b.push(...shopFloor(box,{w:9.77,d:8.41,z:4.49,elevation:.135,tile:p.tile,secondary:p.secondary,planks:id==='coffee'||id==='smoke'}));
  // Lower wall panelling, visible dado and dropped pendant strips, within the old shell.
  for(const x of [-4.88,4.88]){
    add(.035,1.1,8.38,x,.55,4.5,p.trim);
    add(.055,.085,8.38,x,1.09,4.5,p.accent);
    add(.04,2.5,8.38,x,2.40,4.5,p.wall);
  }
  add(9.75,1.1,.035,0,.55,8.68,p.trim);
  add(9.75,2.5,.045,0,2.40,8.68,p.wall);
  add(9.79,.085,.06,0,1.09,8.65,p.accent);
  for(const x of [-2.6,2.6]) for(const z of [3.1,6.5]){
    add(.025,.9,.035,x,5.67,z,0x4d4941);add(2.08,.11,.23,x,5.22,z,0x454440);add(2,.036,.18,x,5.15,z,0xffe4a9);
  }
  const counter=(f,panel=p.trim,top=0xbca984)=>{
    const [w,h,d,x,y,z]=f;
    add(w-.10,h-.14,d-.04,x,y-.045,z,panel);
    add(w,.08,d,x,h-.04,z,top);
    for(let i=1;i<4;i++)add(.027,h*.68,.04,x+w*(i/4-.5),h*.43,z-d/2+.03,p.accent);
  };
  const shelves=(f,tagged=false)=>{
    const [w,h,d,x,,z]=f, wide=w>d, span=wide?w:d;
    for(const y of [.12,.59,1.07,h-.035]){
      add(w,.075,d,x,y,z,p.trim);
      if(y>1.08)continue;
      for(let i=0;i<Math.floor(span/.29);i++){
        const u=(i+.5)*.29-span/2, hh=.15+((i*13+Math.round(y*47))%3)*.056;
        const xx=x+(wide?u:.075),zz=z+(wide?-.09:u);
        add(.166,hh,.16,xx,y+.04+hh/2,zz,stock[(i+Math.round(y*3))%stock.length]);
        if(tagged) add(wide?.14:.013,.052,wide?.013:.14,xx+(wide?0:.086),y+.11,zz+(wide?-.085:0),0xf2e7c8);
      }
    }
    for(const u of [-span/2+.045,span/2-.045])add(wide?.09:w,h,wide?d:.09,x+(wide?u:0),h/2,z+(wide?0:u),p.trim);
  };
  if(id==='mart'){
    shelves(fixtures[0],true);shelves(fixtures[1],true);counter(fixtures[2],0x536163,0xf2dfbe);
    const x=1.9,z=7.25;add(.52,.11,.41,x,1.10,z,0x313c3c);add(.41,.23,.055,x,1.27,z+.135,0x525d5a);
  }
  if(id==='smoke'||id==='disp'){
    shelves(fixtures[0],true);counter(fixtures[1]);
    const [,h,,x,,z]=fixtures[1];
    for(let i=0;i<6;i++){
      const xx=x-.88+i*.30;turn(.074,.08,.17,xx,h+.085,z,i%2?0xa38f73:0xa7b49f,8);turn(.077,.077,.028,xx,h+.18,z,0x49453d,8);
    }
    add(1.84,.78,.065,x,2.02,8.61,p.trim);
    for(let i=-1;i<=1;i++){add(.48,.54,.024,x+i*.55,2.02,8.564,0xdbc8ab);add(.35,.018,.02,x+i*.55,2.03,8.548,p.accent);}
  }
  if(id==='coffee'){
    for(const [w,h,d,x,,z] of fixtures.slice(0,2)){
      add(w,.08,d,x,h-.045,z,0xba8d57);turn(.081,.088,h-.08,x,(h-.08)/2,z,0x373b39,9);turn(.29,.30,.045,x,.025,z,0x414242,11);
      turn(.067,.054,.083,x-.22,h+.035,z-.13,0xf6e9cd,9);
    }
    counter(fixtures[2],0x614a39,0xd3aa71);
    add(.95,.39,.35,.60,1.27,7.44,0xa5aaa1);add(.39,.085,.33,.56,1.14,7.27,0x312d26);add(.26,.24,.18,1.29,1.2,7.46,0x614c38);
    for(const x of [-.37,-.15])turn(.068,.056,.14,x,1.16,7.34,0xf1e0bf,10);
  }
  if(id==='arcade'){
    for(const [w,h,d,x,,z] of fixtures){
      add(w-.17,1.37,d-.04,x-.064,.685,z,p.trim);
      for(const zz of [-d/2+.045,d/2-.045])add(w,h,.085,x,.83,z+zz,p.trim);
      add(.06,.41,d-.16,x+.252,1.27,z,0x182b33);
      add(.026,.34,d-.23,x+.29,1.27,z,0x4e8f9b);
      add(.255,.125,d-.12,x+.257,.89,z,0x757982);
      turn(.046,.045,.083,x+.318,1.01,z-.14,0xdf694d,8);
      turn(.032,.033,.032,x+.32,.963,z+.105,0xe4c964,8);
      add(.08,.17,d-.13,x+.29,1.57,z,0x9a5654);
    }
  }
  return b;
}

// Keep the timber surface just above the existing .18m shoreline sand plane.
// This is finish geometry, not a new walking height or collision surface.
export const TACKLE_FLOOR_ELEVATION=.188;

export function tackleStock({box,cyl}) {
  const parts=[...shopFloor(box,{w:8.3,d:6.64,z:0,tile:0x9c8770,secondary:0x886e53,planks:true,elevation:TACKLE_FLOOR_ELEVATION})];
  const b=(...a)=>parts.push(box(...a)), c=(...a)=>parts.push(cyl(...a));
  // Shallow side cubbies and stocked tackle trays stay inside the existing rack footprint.
  for(const side of [-1,1]){
    for(const y of [.15,.57,1.04,1.65]) b(.55,.078,3.40,side*3.77,y,-.48,0x543d2b);
    for(const z of [-2.13,1.16])b(.55,1.65,.09,side*3.77,.825,z,0x735339);
    b(.065,1.65,3.33,side*3.99,.825,-.48,0x6c4b33);
    for(let i=0;i<6;i++) for(const y of [.27,.70,1.19]){
      const z=-1.8+i*.50;
      b(.34,.20,.29,side*3.73,y,z,[0x9c9870,0x9d6545,0x506f66][i%3]);
      b(.024,.057,.15,side*3.55,y,z,0xd1c399);
    }
  }
  b(4.1,.97,.76,0,.49,-2.2,0x624734);
  // Recessed counter panels read as joinery without exceeding its collision hull.
  for(const x of [-1.29,0,1.29])b(1.05,.56,.025,x,.55,-1.829,0x886342);
  // Tapered blanks, grips and spool silhouettes hang behind the counter,
  // within the inaccessible back-wall gap. All share the existing stock batch.
  b(3.58,.07,.055,0,1.67,-3.13,0x574334);
  b(3.58,.07,.055,0,3.06,-3.13,0x574334);
  for(let i=0;i<6;i++){
    const x=-1.30+i*.52, z=-3.09;
    c(.028,.034,.31,x,1.90,z,0x674c35,6);
    c(.008,.018,1.11,x,2.61,z,i%2?0x526d69:0x384e4c,6);
    c(.047,.047,.047,x+.06,2.03,z+.015,0xb9a27d,6);
  }
  // Two vertical marine siding fields and a low rail, flush to the existing
  // front walls either side of the 2.42m clear doorway. No fake window/door.
  for(const side of [-1,1]){
    const x=side*2.70;
    b(2.72,2.69,.028,x,1.63,3.514,0x293e3a);
    for(let i=0;i<6;i++)b(.414,2.39,.018,x-1.075+i*.43,1.62,3.537,[0x526762,0x4a5f5b,0x5a6d65][i%3]);
    for(const y of [.39,2.87])b(2.72,.11,.031,x,y,3.548,0x8b7051);
    for(const dx of [-1.32,1.32])b(.075,2.50,.025,x+dx,1.63,3.55,0x6f5b45);
  }
  for(let i=-2;i<=2;i++){
    const x=i*.62;
    c(.084,.091,.15,x,1.20,-2.28,0x956c4c,8);
    c(.086,.086,.027,x,1.29,-2.28,0xbdb596,8);
  }
  return parts;
}
