// Original decorative civic scout silhouette for the existing fictional
// INFAMOUS patrol marker. One vertex-coloured opaque instance, with baked
// matte tones and a small status strip. No lights, targeting, mechanics,
// new textures, or gameplay dimensions are introduced.
export const CIVIC_SCOUT_MAX_RADIUS=.46;
export const useCivicScoutArt=(citywide,rollback)=>citywide===true&&rollback!==true;
export function buildCivicScoutGeometry(THREE){
  const pos=[],colors=[],paint=new THREE.Color();
  const tri=(a,b,c,tone,shade=1)=>{
    paint.setHex(tone).multiplyScalar(shade);
    pos.push(...a,...b,...c);
    for(let i=0;i<3;i++)colors.push(paint.r,paint.g,paint.b);
  };
  const quad=(a,b,c,d,tone,shade=1)=>{tri(a,b,c,tone,shade);tri(a,c,d,tone,shade)};
  // Flat facets have baked ambient contrast so the same tiny silhouette
  // remains legible at night without projecting any visible light.
  function shell(cx,cz,rings,n,side,top,bottom){
    const loops=rings.map(([y,rx,rz])=>Array.from({length:n},(_,i)=>{
      const a=(i+.5)*Math.PI*2/n;return [cx+Math.cos(a)*rx,y,cz+Math.sin(a)*rz];
    }));
    for(let k=0;k<loops.length-1;k++)for(let i=0;i<n;i++){
      const j=(i+1)%n;
      const shade=.86+.14*(1+Math.cos(i*Math.PI*2/n-.7))/2;
      quad(loops[k][i],loops[k+1][i],loops[k+1][j],loops[k][j],side(k,i),shade);
    }
    for(let i=0;i<n;i++){
      const j=(i+1)%n,last=loops.length-1;
      tri([cx,rings[0][0],cz],loops[0][i],loops[0][j],bottom);
      tri([cx,rings[last][0],cz],loops[last][j],loops[last][i],top);
    }
  }
  // Compact bevelled graphite capsule; the narrow inset rim has just two
  // warm status accents, not a solid emissive sheet or bulky emissive icon.
  shell(0,0,[[-.09,.145,.17],[-.04,.205,.25],[.018,.215,.255],[.036,.205,.245],[.105,.145,.18]],8,
    (band,i)=>band===0?0x283844:band===1?0x3a4954:band===2?(i===1||i===5?0xf1a75b:0x667784):0x52616d,
    0x5d707d,0x182733);
  // Tiny abstract side details: decorative wings/pods remain entirely
  // inside the old .46m marker sphere. No articulated or working parts.
  for(const x of [-.245,.245]){
    const a=x-.06,b=x+.06,y0=-.025,y1=.025,z0=-.055,z1=.055;
    const p000=[a,y0,z0],p001=[a,y0,z1],p010=[a,y1,z0],p011=[a,y1,z1],
      p100=[b,y0,z0],p101=[b,y0,z1],p110=[b,y1,z0],p111=[b,y1,z1];
    quad(p000,p010,p110,p100,0x33444f);quad(p001,p101,p111,p011,0x33444f);
    quad(p000,p001,p011,p010,0x293b47);quad(p100,p110,p111,p101,0x293b47);
    quad(p010,p011,p111,p110,0x536572);quad(p000,p100,p101,p001,0x1b2a36);
  }
  for(const x of [-.322,.322])shell(x,0,[[-.045,.073,.115],[.044,.073,.115]],6,
    (band,i)=>i===1||i===4?0x82939a:0x394b57,0x687983,0x243541);
  // Small underside tone and flush pale top insignia; no point light/bloom.
  const ring=Array.from({length:8},(_,i)=>{const a=2*Math.PI*i/8;return [Math.cos(a)*.062,-.091,Math.sin(a)*.062]});
  for(let i=0;i<8;i++)tri([0,-.091,0],ring[i],ring[(i+1)%8],0x93c3c2);
  quad([-.043,.106,-.074],[-.043,.106,.074],[.043,.106,.074],[.043,.106,-.074],0x8b9d9f);
  const g=new THREE.BufferGeometry();
  g.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));
  g.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));
  g.computeVertexNormals();g.computeBoundingBox();g.computeBoundingSphere();
  return g;
}
export function buildPatrolArt(THREE,scout){
  return scout?{geometry:buildCivicScoutGeometry(THREE),material:new THREE.MeshBasicMaterial({vertexColors:true})}:
    {geometry:new THREE.OctahedronGeometry(.46),material:new THREE.MeshBasicMaterial({color:0xff754d})};
}
