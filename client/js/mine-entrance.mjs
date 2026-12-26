import {validateMineSite,releaseMineReservations,mountainColliders,entranceDistance} from './mine-entrance-core.mjs';
import {buildMineRock} from './mine-rock-facade.mjs';
import {makeRockPixels,ROCK_TEXTURE_SIZE} from '../mine/rock-texture.mjs';
export function installMineEntrance({THREE,scene,site,reservations,streets,colliders,props,estate,isWet,canOffer,enter,debug=false}){
 if(!site)return null;
 if(!validateMineSite(site,{streets,colliders,reservations,props,estate,isWet})){releaseMineReservations(colliders,reservations);return null;}
 const root=new THREE.Group();root.name='ember-mine-entrance';root.position.set(site.center.x,0,site.center.z);root.rotation.y=site.yaw;
 // Reuse the mine's original tiny mineral tile in the facade. A subtle
 // neutral surface glow retains stone detail under the city's blue night light,
 // not a new light source or bright emissive outline.
 const tile=new THREE.DataTexture(makeRockPixels(),ROCK_TEXTURE_SIZE,ROCK_TEXTURE_SIZE,THREE.RGBAFormat);
 tile.wrapS=tile.wrapT=THREE.RepeatWrapping;tile.generateMipmaps=true;tile.magFilter=THREE.LinearFilter;tile.minFilter=THREE.LinearMipmapLinearFilter;tile.needsUpdate=true;
 const rock=new THREE.MeshStandardMaterial({vertexColors:true,roughness:.96,metalness:.025,map:tile,bumpMap:tile,bumpScale:.12,emissive:0x90877a,emissiveMap:tile,emissiveIntensity:.27});
 const materials={
 path:new THREE.MeshStandardMaterial({color:0x746f65,roughness:.98,emissive:0x665b4c,emissiveIntensity:.18}),
 dark:new THREE.MeshStandardMaterial({color:0x161715,roughness:.9}),
 wood:new THREE.MeshStandardMaterial({color:0x896343,roughness:.91,emissive:0x735334,emissiveIntensity:.17}),
 metal:new THREE.MeshStandardMaterial({color:0x747472,metalness:.33,roughness:.78,emissive:0x4d4540,emissiveIntensity:.16}),
 lamp:new THREE.MeshBasicMaterial({color:0xffc177})
 };
 const R=site.radius,data=buildMineRock(R),geo=new THREE.BufferGeometry();
 geo.setAttribute('position',new THREE.BufferAttribute(data.positions,3));
 geo.setAttribute('color',new THREE.BufferAttribute(data.colors,3));
 geo.setAttribute('uv',new THREE.BufferAttribute(data.uvs,2));
 geo.setIndex(new THREE.BufferAttribute(data.indices,1));geo.computeVertexNormals();
 const normals=geo.getAttribute('normal'),smooth=new THREE.Vector3(),other=new THREE.Vector3();
 for(const [a,b] of data.seams){smooth.fromBufferAttribute(normals,a).add(other.fromBufferAttribute(normals,b)).normalize();normals.setXYZ(a,smooth.x,smooth.y,smooth.z);normals.setXYZ(b,smooth.x,smooth.y,smooth.z);}
 const mound=new THREE.Mesh(geo,rock);mound.name='ember-mine-mountain';root.add(mound);
 // A mining drift portal resting against the rock, with dark entry recess,
 // structural jambs, rail threshold and warm lights; no actual tunnel geometry.
 const boxes=(mat,parts)=>{const mesh=new THREE.InstancedMesh(new THREE.BoxGeometry(1,1,1),mat,parts.length),matrix=new THREE.Matrix4(),q=new THREE.Quaternion();
 parts.forEach(([x,y,z,w,h,d],i)=>{matrix.compose(new THREE.Vector3(x,y,z),q,new THREE.Vector3(w,h,d));mesh.setMatrixAt(i,matrix)});mesh.computeBoundingSphere();root.add(mesh);};
 boxes(materials.path,[[0,.055,R+site.gap/2-.1,2.7,.11,site.gap-.2]]);
 boxes(materials.dark,[[0,1.28,R+.07,3.05,2.56,.16]]);
 boxes(materials.wood,[[-1.62,1.51,R+.32,.28,3.02,.42],[1.62,1.51,R+.32,.28,3.02,.42],[0,2.94,R+.32,3.54,.33,.42],
 [-1.46,2.71,R+.48,.39,.24,.12],[1.46,2.71,R+.48,.39,.24,.12],
 ...Array.from({length:5},(_,i)=>[0,.115,R+.46+i*.49,1.76,.075,.17])]);
 boxes(materials.metal,[[-1.62,.23,R+.44,.34,.46,.30],[1.62,.23,R+.44,.34,.46,.30],[-1.62,2.57,R+.44,.34,.19,.30],[1.62,2.57,R+.44,.34,.19,.30],
 [-.67,.16,R+1.48,.10,.11,2.5],[.67,.16,R+1.48,.10,.11,2.5],
 ...[-1.62,1.62].flatMap(x=>[.32,2.59].flatMap(y=>[-.075,.075].map(d=>[x+d,y,R+.61,.055,.055,.035])))]);
 boxes(materials.lamp,[[-1.52,2.23,R+.59,.17,.28,.14],[1.52,2.23,R+.59,.17,.28,.14]]);
 const canvas=document.createElement('canvas');canvas.width=512;canvas.height=128;const ctx=canvas.getContext('2d');
 ctx.fillStyle='#242722';ctx.fillRect(0,0,512,128);ctx.strokeStyle='#b19b76';ctx.lineWidth=5;ctx.strokeRect(7,7,498,114);
 ctx.textAlign='center';ctx.fillStyle='#e8dfcb';ctx.font='bold 54px sans-serif';ctx.fillText('EMBER MINE',256,60);
 ctx.fillStyle='#ffc177';ctx.font='22px sans-serif';ctx.fillText('FREE LOCAL PRACTICE',256,93);
 const map=new THREE.CanvasTexture(canvas);map.colorSpace=THREE.SRGBColorSpace;
 const sign=new THREE.Mesh(new THREE.PlaneGeometry(3.2,.8),new THREE.MeshBasicMaterial({map}));sign.position.set(0,3.4,R+.6);root.add(sign);
 scene.add(root);
 const [collider]=mountainColliders(site,data.surface);colliders.push(collider);
 (window.__interactors??=[]).push(p=>{
 const d=entranceDistance(site,p);if(!Number.isFinite(d)||!canOffer(p))return null;
 return {d,label:'Enter Ember Mine · free practice',act:()=>{if(Number.isFinite(entranceDistance(site,p))&&canOffer(p))enter();}};
 });
 if(debug)window.__mineEntranceSite=Object.freeze(JSON.parse(JSON.stringify(site)));
 return {root,collider};
}
