import {validateMineSite,releaseMineReservations,mountainColliders,entranceDistance} from './mine-entrance-core.mjs';
export function installMineEntrance({THREE,scene,site,reservations,streets,colliders,props,estate,isWet,canOffer,enter,debug=false}){
 if(!site)return null;
 if(!validateMineSite(site,{streets,colliders,reservations,props,estate,isWet})){releaseMineReservations(colliders,reservations);return null;}
 const root=new THREE.Group();root.name='ember-mine-entrance';root.position.set(site.center.x,0,site.center.z);root.rotation.y=site.yaw;
 const rock=new THREE.MeshStandardMaterial({vertexColors:true,roughness:.96,flatShading:true});
 const materials={
 path:new THREE.MeshStandardMaterial({color:0x57524b,roughness:.98}),
 dark:new THREE.MeshStandardMaterial({color:0x161715,roughness:.9}),
 wood:new THREE.MeshStandardMaterial({color:0x604631,roughness:.91}),
 metal:new THREE.MeshStandardMaterial({color:0x55595b,metalness:.48,roughness:.66}),
 lamp:new THREE.MeshBasicMaterial({color:0xffc177})
 };
 const R=site.radius,steps=32,positions=[],colors=[];
 const tone=new THREE.Color();
 const tri=(a,b,c,base,j)=>{positions.push(...a,...b,...c);tone.setHex(base);tone.multiplyScalar(.83+((j*17+31)%13)*.025);for(let k=0;k<3;k++)colors.push(tone.r,tone.g,tone.b)};
 // Local stepped strata use the same three circular envelopes as collision.
 const bands=[[1,0,3.6,0x716b63],[.73,3.6,9,0x595956],[.45,9,16.5,0x78736b]];
 const ring=(r,y,i)=>{const a=i*2*Math.PI/steps;return [r*Math.sin(a),y,r*Math.cos(a)]};
 for(let k=0;k<bands.length;k++){
 const [f,low,high,col]=bands[k],r=R*f,next=k+1<bands.length?R*bands[k+1][0]:0;
 for(let i=0;i<steps;i++){
 const a=ring(r,low,i),b=ring(r,low,i+1),c=ring(r,high,i+1),d=ring(r,high,i);
 const mid=low+(high-low)*.68,rr=r-.12-((i*7)%5)*.035;
 const u=ring(rr,mid,i),v=ring(rr,mid,i+1);
 tri(a,b,v,col,i+k);tri(a,v,u,col,i+2);tri(u,v,c,col,i+5);tri(u,c,d,col,i+8);
 const e=ring(next,high,i),g=ring(next,high,i+1);
 tri(d,c,g,col,i+3);if(next)tri(d,g,e,col,i+6);
 }}
 const geo=new THREE.BufferGeometry();geo.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));geo.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));geo.computeVertexNormals();
 const mound=new THREE.Mesh(geo,rock);mound.name='ember-mine-mountain';root.add(mound);
 // A mining drift portal resting against the rock, with dark entry recess,
 // structural jambs, rail threshold and warm lights; no actual tunnel geometry.
 const boxes=(mat,parts)=>{const mesh=new THREE.InstancedMesh(new THREE.BoxGeometry(1,1,1),mat,parts.length),matrix=new THREE.Matrix4(),q=new THREE.Quaternion();
 parts.forEach(([x,y,z,w,h,d],i)=>{matrix.compose(new THREE.Vector3(x,y,z),q,new THREE.Vector3(w,h,d));mesh.setMatrixAt(i,matrix)});mesh.computeBoundingSphere();root.add(mesh);};
 boxes(materials.path,[[0,.055,R+site.gap/2-.1,2.7,.11,site.gap-.2]]);
 boxes(materials.dark,[[0,1.28,R+.07,3.05,2.56,.16]]);
 boxes(materials.wood,[[-1.62,1.51,R+.32,.28,3.02,.42],[1.62,1.51,R+.32,.28,3.02,.42],[0,2.94,R+.32,3.54,.33,.42]]);
 boxes(materials.metal,[[-1.62,.23,R+.44,.34,.46,.30],[1.62,.23,R+.44,.34,.46,.30],[-1.62,2.57,R+.44,.34,.19,.30],[1.62,2.57,R+.44,.34,.19,.30],
 [-.67,.14,R+1.48,.08,.12,2.5],[.67,.14,R+1.48,.08,.12,2.5]]);
 boxes(materials.lamp,[[-1.52,2.23,R+.59,.17,.28,.14],[1.52,2.23,R+.59,.17,.28,.14]]);
 const canvas=document.createElement('canvas');canvas.width=512;canvas.height=128;const ctx=canvas.getContext('2d');
 ctx.fillStyle='#242722';ctx.fillRect(0,0,512,128);ctx.strokeStyle='#b19b76';ctx.lineWidth=5;ctx.strokeRect(7,7,498,114);
 ctx.textAlign='center';ctx.fillStyle='#e8dfcb';ctx.font='bold 54px sans-serif';ctx.fillText('EMBER MINE',256,60);
 ctx.fillStyle='#ffc177';ctx.font='22px sans-serif';ctx.fillText('FREE LOCAL PRACTICE',256,93);
 const map=new THREE.CanvasTexture(canvas);map.colorSpace=THREE.SRGBColorSpace;
 const sign=new THREE.Mesh(new THREE.PlaneGeometry(3.2,.8),new THREE.MeshBasicMaterial({map}));sign.position.set(0,3.4,R+.6);root.add(sign);
 scene.add(root);
 colliders.push(...mountainColliders(site));
 (window.__interactors??=[]).push(p=>{
 const d=entranceDistance(site,p);if(!Number.isFinite(d)||!canOffer(p))return null;
 return {d,label:'Enter Ember Mine · free practice',act:()=>{if(Number.isFinite(entranceDistance(site,p))&&canOffer(p))enter();}};
 });
 if(debug)window.__mineEntranceSite=Object.freeze(JSON.parse(JSON.stringify(site)));
 return root;
}
