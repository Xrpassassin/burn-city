import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { pedSignalAspect, planPedSignals } from './city-ped-signals-plan.mjs';

function signalFace(walk) {
  const canvas=document.createElement('canvas');canvas.width=canvas.height=96;
  const g=canvas.getContext('2d');
  g.fillStyle='#191a1d';g.fillRect(0,0,96,96);
  g.strokeStyle=g.fillStyle=walk?'#fff3d9':'#ff7240';
  g.lineCap='round';g.lineJoin='round';
  if(walk){
    g.beginPath();g.arc(54,20,6,0,Math.PI*2);g.fill();
    g.lineWidth=7;
    for(const line of [[[49,32],[42,51],[28,76]],[[42,51],[55,59],[67,76]],[[49,33],[59,42],[70,44]],[[48,33],[37,41],[29,52]]]){
      g.beginPath();line.forEach(([x,y],i)=>i?g.lineTo(x,y):g.moveTo(x,y));g.stroke();
    }
  }else{
    for(const [x,y,h] of [[36,26,24],[45,18,31],[54,16,34],[63,24,28]]){
      g.lineWidth=7;g.beginPath();g.moveTo(x,y);g.lineTo(x,y+h);g.stroke();
    }
    g.beginPath();g.moveTo(31,47);g.lineTo(23,42);g.quadraticCurveTo(18,41,22,50);
    g.lineTo(34,70);g.lineTo(40,79);g.lineTo(58,79);g.quadraticCurveTo(65,67,66,47);g.closePath();g.fill();
  }
  const tex=new THREE.CanvasTexture(canvas);tex.colorSpace=THREE.SRGBColorSpace;return tex;
}
function housing() {
  const colored=(g,hex)=>{
    const flat=g.index?g.toNonIndexed():g;if(flat!==g)g.dispose();
    const c=new THREE.Color(hex),col=new Float32Array(flat.attributes.position.count*3);
    for(let i=0;i<col.length;i+=3){col[i]=c.r;col[i+1]=c.g;col[i+2]=c.b;}
    flat.setAttribute('color',new THREE.BufferAttribute(col,3));return flat;
  };
  const box=(w,h,d,x,y,z,c)=>colored(new THREE.BoxGeometry(w,h,d).translate(x,y,z),c);
  const bits=[
    colored(new THREE.CylinderGeometry(.044,.052,2.65,8).translate(0,1.325,0),0x686c69),
    colored(new THREE.CylinderGeometry(.12,.135,.12,8).translate(0,.06,0),0x464a4c),
    box(.47,.45,.23,0,2.54,.09,0x393b37),
    box(.39,.37,.022,0,2.54,.207,0x191a1d),
    box(.51,.055,.32,0,2.791,.125,0x343631),
    box(.11,.16,.06,0,1.1,.07,0x343637),
    colored(new THREE.CylinderGeometry(.025,.025,.014,10).rotateX(Math.PI/2).translate(0,1.1,.108),0xd6ba7a),
  ];
  const g=mergeGeometries(bits);bits.forEach(o=>o.dispose());return g;
}
export function installPedSignals({scene,graph,tier,free}) {
  const placements=planPedSignals(graph,{tier,free}),count=placements.length*2;
  if(!count)return {placements,count:0,drawCalls:0,update(){}};
  const root=new THREE.Group();root.name='city-pedestrian-signals';
  const frames=new THREE.InstancedMesh(housing(),new THREE.MeshLambertMaterial({vertexColors:true}),count);
  frames.name='pedestrian-signal-housings';root.add(frames);
  const g=new THREE.PlaneGeometry(.365,.35).translate(0,2.54,.223);
  const screens={walk:true,hand:false};
  for(const [key,showWalk] of Object.entries(screens)){
    const display=new THREE.InstancedMesh(g,new THREE.MeshBasicMaterial({map:signalFace(showWalk),toneMapped:false}),count);
    display.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    // The compact set of lit faces changes, but its bounds are the fixed housings.
    display.name='pedestrian-signal-'+key;root.add(display);screens[key]=display;
  }
  const matrices=[],obj=new THREE.Object3D();
  placements.forEach((p,i)=>p.ends.forEach((e,k)=>{
    obj.position.set(e.x,.03,e.z);obj.rotation.y=e.yaw;obj.updateMatrix();
    const m=obj.matrix.clone();matrices.push(m);frames.setMatrixAt(i*2+k,m);
  }));
  frames.computeBoundingSphere();
  Object.values(screens).forEach(o=>{o.boundingSphere=frames.boundingSphere.clone();});
  let last=[];
  const update=t=>{
    const state=placements.map(p=>pedSignalAspect(p.off,t,p.group));
    if(state.every((s,i)=>s===last[i]))return;
    last=state;const counts={walk:0,hand:0};
    state.forEach((s,i)=>{
      if(s==='dark')return;
      screens[s].setMatrixAt(counts[s]++,matrices[i*2]);screens[s].setMatrixAt(counts[s]++,matrices[i*2+1]);
    });
    for(const [s,o] of Object.entries(screens)){o.count=counts[s];o.instanceMatrix.needsUpdate=true;}
  };
  update(performance.now()/1000);
  scene.add(root);
  return {root,placements,count,drawCalls:3,update};
}
