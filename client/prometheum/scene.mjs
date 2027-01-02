import {TOWER,STATIONS} from './core.mjs';
// Three.js is injected so the same asset may be mounted by the city's shared renderer.
// All geometry is original and procedural, no external meshes or textures.
export function createPrometheum(THREE,{interior=false}={}) {
  const root=new THREE.Group(); root.name=interior?'Prometheum command deck':'The Prometheum';
  const materials={},geos={}; const material=(name,color,extra={})=>materials[name]??=new THREE.MeshStandardMaterial({color,roughness:.66,metalness:.35,...extra});
  const m={base:material('base',0x212b35),steel:material('steel',0x495562),dark:material('dark',0x10161c),glass:material('glass',0x173349,{metalness:.65,roughness:.18}),light:material('light',0xf5a555,{emissive:0xf37a20,emissiveIntensity:1.5}),cyan:material('cyan',0x4cd5f0,{emissive:0x28b4f0,emissiveIntensity:.65}),floor:material('floor',0x282e34,{metalness:.4}),white:material('white',0xc7d5de),body:material('body',0x25303b,{metalness:.8,roughness:.34}),window:material('window',0x152d43,{transparent:true,opacity:.13,depthWrite:false,side:THREE.DoubleSide})};
  function mesh(g,mat,x,y,z,parent=root){const o=new THREE.Mesh(g,mat);o.position.set(x,y,z);parent.add(o);return o;}
  function box(w,h,d,mat,x,y,z,parent=root){const key='b'+[w,h,d];return mesh(geos[key]??=new THREE.BoxGeometry(w,h,d),mat,x,y,z,parent);}
  function cyl(r1,r2,h,mat,x,y,z,n=8,parent=root){const key='c'+[r1,r2,h,n];return mesh(geos[key]??=new THREE.CylinderGeometry(r1,r2,h,n),mat,x,y,z,parent);}
  function ring(radius,tube,mat,y,parent=root){const key='r'+[radius,tube];const o=mesh(geos[key]??=new THREE.TorusGeometry(radius,tube,6,48),mat,0,y,0,parent);o.rotation.x=Math.PI/2;return o;}
  if(!interior) {
    cyl(15,17,2,m.base,0,1,0);
    cyl(13,14,4,m.steel,0,3,0); cyl(12,12,63,m.dark,0,35.5,0);
    for(let j=0;j<8;j++){let a=j*Math.PI/4;const pillar=box(1.35,65,2.2,m.steel,Math.sin(a)*11.2,34.5,Math.cos(a)*11.2);pillar.rotation.y=a;
      const strip=box(.2,61,.25,m.light,Math.sin(a)*12.25,34.5,Math.cos(a)*12.25);strip.rotation.y=a;
      for(let f=0;f<13;f++){const v=box(7,2.5,.18,f%3===0?m.cyan:m.glass,Math.sin(a)*11.25,8+f*4.4,Math.cos(a)*11.25);v.rotation.y=a;}
    }
    for(let y=8;y<68;y+=14)ring(12.1,.22,m.steel,y);
    cyl(15,12,5,m.steel,0,68.5,0);cyl(15,15,1,m.light,0,71,0);
    cyl(14.8,14.8,9,m.glass,0,76,0);
    for(let j=0;j<16;j++){let a=j*Math.PI/8;box(.65,10,.65,m.steel,Math.sin(a)*14.2,76,Math.cos(a)*14.2);}
    cyl(11,15.6,3,m.steel,0,82,0);ring(14.9,.22,m.light,81);
    cyl(4,10,5,m.dark,0,85,0);cyl(.28,.45,6,m.steel,0,90.5,0);
    const beacon=cyl(.65,.65,.6,m.light,0,93.6,0,12); beacon.name='Prometheus beacon';
    box(6,6,.4,m.glass,0,4.3,12.15);box(7,.4,5,m.steel,0,.25,15.2);
    box(.35,5,.35,m.light,-3.25,4,12.5);box(.35,5,.35,m.light,3.25,4,12.5);
  } else {
    cyl(13,13,.45,m.floor,0,-.225,0,32);ring(12.4,.075,m.light,.04);ring(4.5,.045,m.cyan,.02);
    cyl(13,13,.6,m.dark,0,6,0,32);ring(11.5,.12,m.light,5.6);
    for(let j=0;j<16;j++){let a=(j+.5)*Math.PI/8;const x=Math.sin(a)*12.7,z=Math.cos(a)*12.7;
      const win=box(4.8,4.6,.09,m.window,x,3,z); win.rotation.y=a;
      const rail=box(5,.85,.28,m.steel,x,.42,z);rail.rotation.y=a;
      const post=box(.26,5.8,.27,m.steel,x,2.9,z);post.rotation.y=a;
    }
    for(let j=0;j<8;j++){let a=j*Math.PI/4;const beam=box(.15,.05,9,m.dark,Math.sin(a)*6,.025,Math.cos(a)*6);beam.rotation.y=a;}
    for(const s of STATIONS){const group=new THREE.Group();group.name=s.name;group.position.set(s.x,0,s.z);group.rotation.y=Math.atan2(-s.x,-s.z);root.add(group);
      if(s.id==='supervisor'){
        cyl(1.45,1.65,.28,m.base,0,.14,0,12,group);ring(1.3,.055,m.light,.3,group);
        const avatar=new THREE.Group();avatar.position.y=.31;group.add(avatar);avatar.name='Prometheus visual avatar (disconnected)';
        box(.68,.72,.32,m.body,0,1.38,0,avatar);box(.48,.24,.29,m.steel,0,.96,0,avatar);
        cyl(.23,.19,.44,m.body,0,2.01,0,8,avatar);box(.35,.065,.035,m.light,0,2.03,.21,avatar);
        for(const sign of [-1,1]){box(.25,.66,.25,m.body,sign*.18,.54,0,avatar);box(.28,.13,.43,m.steel,sign*.18,.15,.06,avatar);box(.22,.62,.23,m.body,sign*.48,1.34,.02,avatar);box(.26,.18,.25,m.steel,sign*.48,.96,.02,avatar);}
        box(.09,.23,.035,m.light,0,1.42,.18,avatar);continue;
      }
      box(2.3,.12,1.4,m.steel,0,.06,0,group);box(1.7,.8,.85,m.base,0,.52,0,group);box(2.35,.14,1.1,m.dark,0,1,0,group);
      const screen=box(1.72,.8,.08,m.cyan,0,1.49,-.31,group);screen.rotation.x=-.22;
      box(1.7,.08,.08,m.light,0,1.05,.52,group);
    }
    // Central holographic city model. No live city map is implied.
    cyl(2.6,2.95,.55,m.base,0,.275,0,32);ring(2.3,.05,m.cyan,.58);
    for(let i=0;i<22;i++){let a=i*2.4,r=.4+((i*13)%17)/17*1.7,h=.12+(i%7)*.09;box(.18,h,.18,m.cyan,Math.cos(a)*r,.57+h/2,Math.sin(a)*r);}
  }
  return {root,dispose(){root.removeFromParent();Object.values(geos).forEach(g=>g.dispose());Object.values(materials).forEach(m=>m.dispose());}};
}
