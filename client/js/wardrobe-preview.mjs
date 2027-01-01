// Isolated character stage on the City's existing renderer. Draw only on a
// new look, rotate or resize; no second WebGL context or perpetual readback.
import * as THREE from 'three';
import { mountDefaultPlayerAvatar } from './default-player-avatar.mjs';

const MAX_EDGE = 384;
const INSPECTION_ID='burned-knight-inspection';
export function wardrobePreview({ renderer, canvas, stage, status, controls, canInspectFirekeeper=()=>false }) {
  const ctx=canvas.getContext('2d');
  if(!renderer||!ctx){
    status.textContent='3D preview unavailable on this device. You can still equip looks.';
    controls.forEach(b=>b.disabled=true);
    return { select(){}, inspectFirekeeper(){return false;}, cancelInspection(){},turn(){}, zoom(){}, dispose(){} };
  }
  const scene=new THREE.Scene();
  const camera=new THREE.OrthographicCamera(-1,1,1,-1,.1,20);
  camera.position.set(0,1.25,-4.5);camera.lookAt(0,1.02,0);
  // Warm studio key, cool fill and soft floor. No shadows, bloom or new assets.
  scene.background=new THREE.Color(0x20232b);
  const hemi=new THREE.HemisphereLight(0xf6f4ed,0x80859c,1.8);
  const key=new THREE.DirectionalLight(0xffe2c5,2.1);key.position.set(-3,4,-4);
  const fill=new THREE.DirectionalLight(0xa9d4ff,1.05);fill.position.set(3,2,-1);
  const rim=new THREE.DirectionalLight(0xffb16a,1.4);rim.position.set(0,3,3);
  scene.add(hemi,key,fill,rim);
  const plinth=new THREE.Mesh(new THREE.CylinderGeometry(.88,1.03,.12,40),new THREE.MeshStandardMaterial({color:0x3b4148,roughness:.87,metalness:.16}));
  plinth.position.y=-.065;scene.add(plinth);
  const trim=new THREE.Mesh(new THREE.TorusGeometry(.86,.012,6,40),new THREE.MeshBasicMaterial({color:0x8f7761}));
  trim.rotation.x=-Math.PI/2;trim.position.y=.002;scene.add(trim);
  const root=new THREE.Group();scene.add(root);
  let handle=null, target=null, pixels=null, image=null, selected=null, label='', angle=0, detail=false, disposed=false, wait=0, frame=0, job=0, inspection=false, inspectionTriangles=0;
  const now=()=>performance.now();
  const setControls=ready=>controls.forEach(b=>{b.disabled=!ready;});
  function fail(){
    canvas.hidden=true;stage.setAttribute('aria-busy','false');
    status.textContent='3D preview unavailable. You can still equip this look.';setControls(false);
  }
  const authorized=()=>!inspection||canInspectFirekeeper()===true;
  const ready=()=>!disposed&&authorized()&&!!handle?.ready;
  function cancelInspection(){
    if(!inspection)return;
    ++job;clearTimeout(wait);cancelAnimationFrame(frame);frame=0;
    handle?.dispose();handle=null;root.clear();target?.dispose();pixels=image=target=null;
    inspection=false;inspectionTriangles=0;selected=null;canvas.hidden=true;delete canvas.dataset.previewModel;delete canvas.dataset.previewTriangles;
    stage.setAttribute('aria-busy','false');status.textContent='Selected NFT is no longer verified.';setControls(false);
  }
  function draw(){
    frame=0;if(!authorized()){cancelInspection();return;}if(!ready())return;
    const box=stage.getBoundingClientRect();
    if(box.width<=1||box.height<=1)return;
    const factor=Math.min(1.2,MAX_EDGE/Math.max(box.width,box.height));
    const w=Math.max(1,Math.round(box.width*factor)), h=Math.max(1,Math.round(box.height*factor));
    if(!target||target.width!==w||target.height!==h){
      target?.dispose();target=new THREE.WebGLRenderTarget(w,h,{depthBuffer:true,stencilBuffer:false});
      target.texture.colorSpace=THREE.SRGBColorSpace;
      pixels=new Uint8Array(w*h*4); image=ctx.createImageData(w,h);
      canvas.width=w;canvas.height=h;
    }
    root.rotation.y=angle;
    root.updateMatrixWorld(true);
    const aspect=w/h, view=detail?Math.max(.88,.64/aspect):Math.max(2.46,1.62/aspect);
    camera.left=-view*aspect/2;camera.right=view*aspect/2;camera.top=view/2;camera.bottom=-view/2;
    if(detail){
      // Frame the real rig's head (short/tall folk differ) rather than a
      // fixed portrait crop. The rigless owned mage uses its authored hood.
      let head;root.traverse(o=>{if(!head&&o.isBone&&(o.name==='Head'||(inspection&&o.name.toLowerCase()==='head')))head=o;});
      const y=head?.getWorldPosition(new THREE.Vector3()).y??1.9;
      camera.position.set(0,y+.02,-4.5);camera.lookAt(0,y+.02,0);
    }else{
      camera.position.set(0,1.25,-4.5);camera.lookAt(0,1.02,0);
    }
    camera.updateProjectionMatrix();
    // The existing city compositor owns its render target; restore it even
    // when a device loses the context during a preview.
    const old=renderer.getRenderTarget(), face=renderer.getActiveCubeFace?.(), mip=renderer.getActiveMipmapLevel?.(), auto=renderer.autoClear;
    try {
      renderer.autoClear=true;
      renderer.setRenderTarget(target);
      renderer.render(scene,camera);
      renderer.readRenderTargetPixels(target,0,0,w,h,pixels);
      for(let y=0;y<h;y++)image.data.set(pixels.subarray((h-y-1)*w*4,(h-y)*w*4),y*w*4);
      ctx.putImageData(image,0,0);
    }catch(e){console.warn('Wardrobe preview unavailable',e);fail();return;}
    finally{renderer.setRenderTarget(old,face,mip);renderer.autoClear=auto;}
    canvas.hidden=false;canvas.dataset.previewModel=selected;if(inspection)canvas.dataset.previewTriangles=String(inspectionTriangles);else delete canvas.dataset.previewTriangles;canvas.dataset.angle=angle.toFixed(3);canvas.dataset.view=detail?'face':'full';
    canvas.setAttribute('aria-label',(detail?'3D face preview of ':'3D full-body preview of ')+label);
    stage.setAttribute('aria-busy','false');status.textContent=label;setControls(true);
  }
  function requestDraw(){if(!frame&&ready())frame=requestAnimationFrame(draw);}
  const observer=new ResizeObserver(requestDraw);observer.observe(stage);
  function select(look){loadLook(look,false);}
  function inspectFirekeeper(){
    const box=stage.getBoundingClientRect();
    if(disposed||canInspectFirekeeper()!==true||box.width<=1||box.height<=1)return false;
    angle=0;detail=false;
    if(inspection){requestDraw();return true;}
    loadLook({id:INSPECTION_ID,label:'The Burned Knight'},true);
    return true;
  }
  function loadLook(look,special){
    if(disposed||!look||look.id===selected||(special&&canInspectFirekeeper()!==true))return;
    const id=++job;
    clearTimeout(wait);cancelAnimationFrame(frame);frame=0;
    handle?.dispose();handle=null;root.clear();
    inspection=special;inspectionTriangles=0;selected=look.id;label=look.label;
    delete canvas.dataset.previewModel;delete canvas.dataset.previewTriangles;canvas.hidden=true;stage.setAttribute('aria-busy','true');
    status.textContent='Loading '+label+'…';setControls(false);
    try {
      handle=mountDefaultPlayerAvatar(root,{model:selected,height:2,variant:'thirdPerson',
        ...(special?{firekeeper:true,onFirekeeperVisual:v=>{inspectionTriangles=v?.getObjectByProperty('isSkinnedMesh',true)?.geometry.index.count/3||0;}}:{}),fallback:(_visible,reason)=>{if(reason==='missing'&&id===job&&!disposed){clearTimeout(wait);fail();}}});
    }catch{fail();return;}
    const started=now();
    const poll=()=>{
      if(disposed||id!==job)return;
      if(!authorized()){cancelInspection();return;}
      if(ready()){
        // Frame the same playable rig in its authored idle rather than T-pose.
        handle.update(.1,'Idle',0);
        requestDraw();
      }else if(now()-started>30000){fail();}
      else wait=setTimeout(poll,70);
    };
    poll();
  }
  function turn(radians){if(!ready())return;angle=(angle+radians)%(Math.PI*2);requestDraw();}
  function zoom(on){if(!ready())return;detail=Boolean(on);requestDraw();}
  function dispose(){
    if(disposed)return;disposed=true;++job;
    clearTimeout(wait);cancelAnimationFrame(frame);observer.disconnect();
    handle?.dispose();root.clear();target?.dispose();plinth.geometry.dispose();plinth.material.dispose();trim.geometry.dispose();trim.material.dispose();
    pixels=image=target=null;
  }
  return {select,inspectFirekeeper,cancelInspection,turn,zoom,dispose};
}
