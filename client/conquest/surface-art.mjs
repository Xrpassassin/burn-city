// Local scenery only: deterministic surface detail, no terrain height or collision writes.
import * as THREE from 'three';

const profiles = Object.freeze({
  refinery: { light:0xffddb7, fill:0xddd8cd, bounce:0x47372a, pos:[-86,64,35], pad:0x66554b, layering:.48 },
  relay: { light:0xffefd8, fill:0xc9dff4, bounce:0x3e444e, pos:[-76,55,52], pad:0x545c60, layering:.28 },
  glass: { light:0xffe6dc, fill:0xd1ccf6, bounce:0x443955, pos:[-79,69,33], pad:0x67637c, layering:.4 },
});
const profileOf = key => Object.hasOwn(profiles,key) ? profiles[key] : profiles.relay;

export function surfaceLighting(key) {
  const t=profileOf(key), fill=new THREE.HemisphereLight(t.fill,t.bounce,1.28);
  const sun=new THREE.DirectionalLight(t.light,2.05); sun.position.set(...t.pos);
  return [fill,sun]; // no shadow maps or postprocessing
}
function tile(key){
  const n=128, p=new Uint8Array(n*n*4);
  const strata=profileOf(key).layering, TAU=Math.PI*2;
  for(let y=0;y<n;y++)for(let x=0;x<n;x++){
    const u=x/n*TAU,v=y/n*TAU;
    const grit=(Math.imul(x+1009,1103515245)^Math.imul(y+1699,214013))>>>0;
    const fleck=((grit^(grit>>>13))&255)/255;
    const ripples=Math.sin(3*u+5*v+Math.sin(u-v)*2)*.32+Math.cos(5*u-2*v)*.17+Math.sin(2*v+Math.cos(u))*strata;
    const t=Math.max(155,Math.min(255,222+Math.round(18*ripples+32*(fleck-.5))));
    const i=(y*n+x)*4;p[i]=p[i+1]=p[i+2]=t;p[i+3]=255;
  }
  const tex=new THREE.DataTexture(p,n,n,THREE.RGBAFormat);
  tex.wrapS=tex.wrapT=THREE.RepeatWrapping; tex.repeat.set(31,31);
  tex.generateMipmaps=true;tex.minFilter=THREE.LinearMipmapLinearFilter;tex.magFilter=THREE.LinearFilter;
  tex.needsUpdate=true;return tex;
}
export function dressTerrain(geo,key,baseColor,accentColor,posts,groundY){
  const t=profileOf(key), pos=geo.attributes.position, col=new Float32Array(pos.count*3);
  const base=new THREE.Color(baseColor), accent=new THREE.Color(accentColor), pad=new THREE.Color(t.pad), c=new THREE.Color();
  for(let i=0;i<pos.count;i++){
    const x=pos.getX(i), z=pos.getZ(i), y=groundY(x,z); pos.setY(i,y);
    const band=Math.max(0,Math.min(1,.36+.18*Math.sin(x*.075+Math.cos(z*.061)*2)+.11*Math.sin(z*.21+x*.16)));
    c.copy(base).lerp(accent,band).multiplyScalar(1.06+Math.min(.18,Math.max(-.12,y*.026)));
    const d=Math.min(...posts.map(p=>Math.hypot(x-p.x,z-p.z)));
    c.lerp(pad,Math.max(0,Math.min(.78,(21-d)/14)));
    c.toArray(col,i*3);
  }
  geo.setAttribute('color',new THREE.BufferAttribute(col,3));
  geo.computeVertexNormals();
  const grain=tile(key);
  return new THREE.MeshStandardMaterial({vertexColors:true,roughness:.96,metalness:0,map:grain,bumpMap:grain,bumpScale:key==='glass'?.09:.20});
}
// Instanced cover keeps its existing geometry/envelope; variation comes from color.
export function shadeRocks(mesh,baseColor,rocks){
  const base=new THREE.Color(baseColor), tint=new THREE.Color();
  rocks.forEach((r,i)=>mesh.setColorAt(i,tint.copy(base).multiplyScalar(.82+.23*(.5+.5*Math.sin(r.x*.23+r.z*.17)))));
}

// Painted horizon and distant terrain only. The ring is outside the square
// 120m playfield even on its corners and cannot participate in collision.
export function surfaceHorizon(scene,key,sky,fog){
  const horizon=new THREE.Color(fog).lerp(new THREE.Color(0xbab0a0),.23);
  const zenith=new THREE.Color(key==='refinery'?0x212435:key==='glass'?0x26213e:0x111925);
  const glow=new THREE.Color(key==='refinery'?0xe39f6d:key==='glass'?0xa398c8:0xcbd7df);
  const dome=new THREE.Mesh(new THREE.SphereGeometry(300,16,10),new THREE.ShaderMaterial({
    side:THREE.BackSide,depthWrite:false,uniforms:{horizon:{value:horizon},zenith:{value:zenith},glow:{value:glow}},
    vertexShader:`varying vec3 direction;
      void main(){ direction=position; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); gl_Position.z=gl_Position.w; }`,
    fragmentShader:`varying vec3 direction; uniform vec3 horizon,zenith,glow;
      void main(){ vec3 d=normalize(direction); float h=max(0.0,d.y);
        vec3 c=mix(horizon,zenith,smoothstep(0.0,.58,h));
        float sun=max(0.0,dot(d,normalize(vec3(-.75,.16,-.63))));
        c=mix(c,glow,pow(sun,14.0)*.45);
        gl_FragColor=vec4(c,1.0);
        #include <colorspace_fragment>
      }`
  }));
  dome.name='cq_horizon_sky';dome.renderOrder=-100;dome.frustumCulled=false;scene.add(dome);
  // World-space low-poly silhouettes are cheap, terrain colored, misted,
  // noninteractive, and never sit in front of a playable piece of cover.
  const p=[],colors=[],N=80, base=new THREE.Color(sky).lerp(new THREE.Color(fog),.18), c=new THREE.Color();
  const ring=(i,top)=>{
    const a=i/N*Math.PI*2, range=181+7*Math.sin(a*4);
    const peak=Math.pow(Math.max(0,Math.sin(a*5+2)+.42*Math.sin(a*11)+.18*Math.cos(a*19)),1.2);
    return [Math.cos(a)*range,top?7+(key==='glass'?13:25)*peak:-18,Math.sin(a)*range];
  };
  for(let i=0;i<N;i++){
    c.copy(base).multiplyScalar(.66+.34*(.5+.5*Math.sin(i*.66)));
    for(const v of [ring(i,false),ring(i+1,false),ring(i,true),ring(i,true),ring(i+1,false),ring(i+1,true)]){
      p.push(...v);colors.push(c.r,c.g,c.b);
    }
  }
  const g=new THREE.BufferGeometry();
  g.setAttribute('position',new THREE.Float32BufferAttribute(p,3));
  g.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));
  const ridges=new THREE.Mesh(g,new THREE.MeshBasicMaterial({vertexColors:true,side:THREE.DoubleSide}));
  ridges.name='cq_horizon_ridges';scene.add(ridges);
}
