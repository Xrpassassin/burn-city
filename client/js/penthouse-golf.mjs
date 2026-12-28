// North wall between the host and the bar. Local +Z faces the open aisle.
// Stop at z=-2.55, clear of the bed corner at (40.2,-2.15).
const X=37.65,Y=7,Z=-6.55,DEPTH=4;
export const mat={x:X,y:Y,z:Z+3.95,r:1.4};

export function atMat({pos,onGround,seated}){
  return onGround&&!seated&&Math.abs(pos.y-Y)<.1&&Math.hypot(pos.x-mat.x,pos.z-mat.z)<mat.r;
}

export function bayBlocked(x,z,r){
  const u=x-X,v=z-Z;
  // Include the launch monitor and the rack, allowing the full stance aisle.
  if(Math.abs(u-1.6)<.11+r&&Math.abs(v-3.88)<.18+r)return true;
  return Math.abs(u)<2.8+r&&v<DEPTH+.055+r&&v>-.15-r&&
    (v<.12+r||Math.abs(u)>2.6-r||(u<-2.1+r&&v>2.9-r));
}

// Original illustrated course on the idle projection screen. No second renderer.
function projection(g){
  let seed=37;
  const random=()=> (seed=seed*16807%2147483647)/2147483647;
  const sky=g.createLinearGradient(0,0,0,305);
  for(const [p,c] of [[0,'#4284ab'],[.64,'#add6e2'],[1,'#ffedc8']])sky.addColorStop(p,c);
  g.fillStyle=sky;g.fillRect(0,0,1024,576);
  for(let i=0;i<3;i++){
    g.fillStyle=['#8daab0','#698e94','#456c68'][i];
    g.beginPath();g.moveTo(0,355);
    for(let x=0;x<=1024;x+=4)g.lineTo(x,215+33*i+24*Math.sin(x/90+i)+12*Math.cos(x/45)+random()*6);
    g.lineTo(1024,355);g.fill();
  }
  g.fillStyle='#60813a';g.fillRect(0,320,1024,256);
  for(let i=0;i<280;i++){
    const x=random()*1024,d=Math.abs(x-526)/520,h=20+random()*190*d*d,y=320+45*d*d;
    g.fillStyle=['#234432','#345d38','#486736','#203f39'][i%4];
    for(let k=0;k<7;k++){
      const w=h*(.04+.015*k),b=y-h+h*k*.12;
      g.beginPath();g.moveTo(x,b);g.lineTo(x-w,b+.29*h);g.lineTo(x+w,b+.29*h);g.fill();
    }
  }
  for(let j=0;j<256;j++){
    g.fillStyle=Math.floor(Math.sqrt(j)*1.3)%2?'#8eb749':'#99c550';
    const w=54+j*1.45;
    g.fillRect(512+Math.sin(j/56)*55-w,320+j,2*w,1);
  }
  for(const [x,y,w,h,c] of [[360,366,65,8,'#edce94'],[715,395,92,14,'#edce94'],[537,331,89,7,'#b5d95f']]){
    g.fillStyle=c;g.beginPath();g.ellipse(x,y,w,h,0,0,Math.PI*2);g.fill();
  }
  g.fillStyle='#fff';g.fillRect(531,282,3,49);
  g.fillStyle='#f44b22';g.fillRect(534,282,23,14);
  g.fillStyle='#092423dd';g.fillRect(28,26,252,63);
  g.fillStyle='#fff3cb';g.font='bold 21px sans-serif';g.fillText('E M B E R   L I N K S',45,54);
  g.fillStyle='#e1eddf';g.font='15px sans-serif';g.fillText('01    /    CINDER GREEN',45,77);
}

export function buildBay(T){
  // Baked felt and acoustic fabric, generated only on first verified visit.
  function grain(g){
    const pixels=g.getImageData(0,0,1024,576),data=pixels.data;
    let n=31;
    for(let i=0;i<data.length;i+=4){
      n=(Math.imul(n,1664525)+1013904223)>>>0;
      const v=(n>>>28)-7;
      data[i]+=v;data[i+1]+=v;data[i+2]+=v;
    }
    g.putImageData(pixels,0,0);
  }
  const group=new T.Group();group.position.set(X,Y,Z);
  const pieces=[],pose=new T.Object3D();
  const box=(x,y,z,w,h,d,color,angle=0)=>pieces.push({x,y,z,w,h,d,color,angle});
  function panel(x,y,z,w,h,ry,rx,draw){
    const canvas=document.createElement('canvas');canvas.width=1024;canvas.height=576;
    draw(canvas.getContext('2d'));
    const map=new T.CanvasTexture(canvas);map.colorSpace=T.SRGBColorSpace;
    const plane=new T.Mesh(new T.PlaneGeometry(w,h),new T.MeshBasicMaterial({map,toneMapped:false}));
    plane.position.set(x,y,z);plane.rotation.set(rx,ry,0);group.add(plane);
  }
  panel(0,1.86,.12,4.96,2.79,0,0,projection);
  box(0,1.98,0,5.6,3.96,.2,0x0b0d11);
  box(0,3.89,DEPTH/2,5.6,.2,DEPTH,0x191b20);
  box(0,3.7,DEPTH-.05,5.6,.32,.13,0x242328);
  box(0,3.54,DEPTH+.02,5.6,.018,.025,0xe6ac65);
  for(const s of [-1,1]){
    box(s*2.7,1.9,DEPTH/2,.2,3.8,DEPTH,0x16171a);
    box(s*2.66,1.77,DEPTH-.01,.28,3.54,.08,0x543929);
    box(s*2.55,1.77,DEPTH+.04,.022,3.54,.025,0xffc079);
    panel(s*2.59,1.88,DEPTH/2+.04,DEPTH-.16,3.74,-s*Math.PI/2,0,g=>{
      g.fillStyle='#090b10';g.fillRect(0,0,1024,576);
      for(let i=0;i<8;i++)for(let j=0;j<4;j++){
        g.fillStyle='#27282c';g.fillRect(i*128,j*144,125,141);
        g.fillStyle='#38373b';g.fillRect(i*128,j*144,125,2);
      }
      for(const x of [192,832]){
        const glow=g.createRadialGradient(x,84,0,x,84,260);
        glow.addColorStop(0,'#ffbd68ae');glow.addColorStop(1,'#ff942a00');
        g.fillStyle=glow;g.fillRect(0,0,1024,576);
        g.fillStyle='#fff1bd';g.fillRect(x-6,66,12,91);
      }
      grain(g);
    });
    for(const z of [1,2.35,3.7]){
      box(s*1.75,3.77,z,.31,.06,.31,0x09090a);
      box(s*1.75,3.73,z,.21,.025,.21,0xffe3ad);
    }
  }
  panel(0,.012,2.51,5.04,4.8,0,-Math.PI/2,g=>{
    g.fillStyle='#254627';g.fillRect(0,0,1024,576);
    for(const x of [264,760]){
      const glow=g.createRadialGradient(x,206,10,x,206,395);
      glow.addColorStop(0,'#96b95188');glow.addColorStop(1,'#65883900');
      g.fillStyle=glow;g.fillRect(0,0,1024,576);
    }
    for(let i=0;i<1024;i+=64){g.fillStyle='#00190815';g.fillRect(i,0,32,576)}
    const edge=g.createLinearGradient(0,0,1024,0);
    for(const [p,c] of [[0,'#010802a0'],[.15,'#01080200'],[.85,'#01080200'],[1,'#010802a0']])edge.addColorStop(p,c);
    g.fillStyle=edge;g.fillRect(0,0,1024,576);
    g.shadowColor='#020600';g.shadowBlur=18;g.fillStyle='#081808cc';
    g.fillRect(271,370,481,179);g.fillRect(805,430,64,48);g.fillRect(0,331,121,145);
    grain(g);
  });
  box(0,.022,3.95,2.35,.032,1.5,0x101a16);
  panel(0,.055,3.95,2.26,1.4,0,-Math.PI/2,g=>{
    const light=g.createRadialGradient(660,260,50,660,260,700);
    light.addColorStop(0,'#609046');light.addColorStop(1,'#284627');
    g.fillStyle=light;g.fillRect(0,0,1024,576);
    g.fillStyle='#97c35c80';g.fillRect(628,8,120,560);
    g.fillStyle='#d9e493';g.fillRect(684,55,6,95);g.fillRect(684,422,6,95);
    g.fillStyle='#112a16';g.beginPath();g.ellipse(696,286,18,10,0,0,Math.PI*2);g.fill();
    grain(g);
  });
  const ball=new T.Mesh(new T.SphereGeometry(.029,16,10),new T.MeshBasicMaterial({color:0xffffff}));
  ball.position.set(.39,.096,3.94);group.add(ball);
  box(.39,.069,3.94,.014,.023,.014,0xffebbe);
  // Launch monitor and its two lenses.
  box(1.60,.145,3.88,.19,.265,.34,0x17191c);
  for(const z of [3.81,3.95])box(1.50,.18,z,.023,.065,.06,0x607e89);
  box(1.60,.24,4.055,.1,.012,.01,0x64fac2);
  box(-2.34,.12,3.42,.44,.22,.99,0x17191b);
  box(-2.5,.56,3.42,.07,.85,.97,0x342922);
  box(-2.4,.94,3.42,.24,.055,1.01,0x895934);
  box(-2.28,.95,3.42,.014,.012,1.01,0xe9b47b);
  for(let i=0;i<6;i++){
    const z=3.03+i*.155,h=1.01+i*.044;
    box(-2.33,h/2+.19,z,.021,h,.021,0xb9b9b3,.12);
    box(-2.38,h+.08,z,.037,.23,.037,0x171419,.12);
    box(-2.19,.25,z,.17,.082,.055,0xa09a8c,-.18);
  }
  const batch=new T.InstancedMesh(new T.BoxGeometry(),new T.MeshBasicMaterial(),pieces.length);
  pieces.forEach(({x,y,z,w,h,d,color,angle},i)=>{
    pose.position.set(x,y,z);pose.scale.set(w,h,d);pose.rotation.z=angle;pose.updateMatrix();
    batch.setMatrixAt(i,pose.matrix);batch.setColorAt(i,new T.Color(color));
  });
  group.add(batch);
  return group;
}

// Keep the actual lounge alive. A street ticket cannot represent a private
// interior. Use the same markup, styles and game without framing a page.
export function playGolf(root,input,onEnd){
  const dialog=document.createElement('dialog'),host=document.createElement('div');
  dialog.id='towerGolf';dialog.setAttribute('aria-label','Ember Links practice');
  dialog.style.cssText='position:fixed;inset:0;width:100%;height:100%;max-width:none;max-height:none;border:0;margin:0;padding:0;background:#10231d;pointer-events:auto';
  const shadow=host.attachShadow({mode:'open'});
  const loading=document.createElement('button');
  loading.textContent='← Lounge · Loading practice…';loading.style.cssText='margin:8px;min-height:44px';
  const {yaw,pitch}=input.yp,abort=new AbortController();
  let dispose;
  function neutral(){
    for(const k of Object.keys(input.keys))input.keys[k]=0;
    for(const k of Object.keys(input.tb))input.tb[k]=0;
    Object.assign(input.joy,{x:0,y:0,id:null});
    Object.assign(input.yp,{yaw,pitch});
  }
  function end(){
    if(abort.signal.aborted)return;
    abort.abort();
    try{dispose?.()}finally{neutral();dialog.close();dialog.remove();onEnd?.()}
  }
  loading.onclick=end;
  dialog.onclose=end;
  for(const type of ['pagehide','bc:wallet-changed','burntower:close']){
    window.addEventListener(type,end,{signal:abort.signal});
  }
  dialog.oncancel=e=>{e.preventDefault();end()};
  for(const type of ['keydown','keyup','pointerdown','pointermove','pointerup','wheel','click']){
    dialog.addEventListener(type,e=>e.stopPropagation());
  }
  neutral();dialog.append(loading,host);root.append(dialog);
  try{dialog.showModal()}catch(error){end();throw error}
  async function source(name){
    const response=await fetch(new URL('../golf/'+name,import.meta.url),{signal:abort.signal});
    if(!response.ok)throw new Error('Golf unavailable');
    return response.text();
  }
  Promise.all([import('../golf/golf.mjs'),source('index.html'),source('golf.css')]).then(([{mountGolf},html,css])=>{
    if(abort.signal.aborted||!dialog.isConnected)return end();
    const page=new DOMParser().parseFromString(html,'text/html');
    const style=document.createElement('style');
    style.textContent=css.replace(':root',':host');
    const body=document.createElement('body');
    for(const selector of ['header','#stats','#field','#controls'])body.append(page.querySelector(selector));
    shadow.append(style,body);
    dispose=mountGolf(shadow,end);
    loading.remove();shadow.getElementById('return').focus();
  }).catch(()=>{
    if(abort.signal.aborted)return;
    dispose?.();dispose=null;host.remove();loading.textContent='← Lounge · Practice unavailable';
  });
  return end;
}

// Separate from the public practice rollout. Unknown scenes fail closed.
export function loungeGolfEnabled(query,scene){
  const q=new URLSearchParams(query);
  return scene==='xrpl'&&(!q.has('city')||q.get('city')==='xrpl')&&
    q.get('planetary')!=='1'&&q.get('penthouse')!=='0'&&
    q.get('loungegolf')!=='0'&&q.get('golf')!=='0';
}
