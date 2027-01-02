import {TOWER,STATIONS,stepPlayer,nearbyStation,readTelemetry,proposalDraft,readNpcIdeas} from './core.mjs';
import {createPrometheum} from './scene.mjs';
const $=id=>document.getElementById(id);
let refreshing=false;
async function refresh(){
  if(refreshing)return;refreshing=true;$('refresh').disabled=true;$('connection').textContent='CHECKING';
  try{
    const r=await readTelemetry();
    $('players').textContent=r.health?.players??'—';$('rooms').textContent=r.health?.rooms??'—';
    $('health').textContent=r.health?'Responding':'Unavailable';
    $('source').textContent=r.release?.source??'Unknown';$('revision').textContent=r.release?.commit?.slice(0,12)??'Unknown';
    $('connection').dataset.state=r.health?'online':'unknown';$('connection').textContent=r.health?'SERVER RESPONDING':'UNAVAILABLE';
    $('timestamp').textContent='Checked '+new Date(r.checkedAt).toLocaleTimeString()+' · read-only';
  }finally{refreshing=false;$('refresh').disabled=false;}
}
$('refresh').addEventListener('click',refresh);
$('proposal-form').addEventListener('submit',ev=>{
  ev.preventDefault();const draft=proposalDraft($('proposal-title').value,$('proposal-description').value);
  if(!draft){$('proposal-status').textContent='Enter a clear title and description.';return;}
  $('proposal-output').value=JSON.stringify(draft,null,2);$('proposal-output').hidden=false;$('proposal-output').focus();$('proposal-output').select();
  $('proposal-status').textContent='Local draft prepared. Copy it for owner review; nothing was submitted.';
});
$('npc-refresh').addEventListener('click',async()=>{
  $('npc-refresh').disabled=true;$('npc-status').textContent='Reading existing NPC feedback…';$('npc-ideas').replaceChildren();
  try{const ideas=await readNpcIdeas();$('npc-status').textContent=ideas===null?'NPC feedback unavailable.':ideas.length?ideas.length+' existing suggestions · review only.':'No shared suggestions currently available.';
    for(const idea of ideas??[]){const li=document.createElement('li');li.textContent=idea.name+': '+idea.request;$('npc-ideas').append(li);}
  }finally{$('npc-refresh').disabled=false;}
});
refresh();
try{
  const THREE=await import('../vendor/three/build/three.module.min.js');
  const canvas=$('view');const renderer=new THREE.WebGLRenderer({canvas,antialias:true,powerPreference:'low-power'});
  renderer.setPixelRatio(Math.min(devicePixelRatio||1,1.6));renderer.setClearColor(0x0c151f);
  const scene=new THREE.Scene();scene.background=new THREE.Color(0x111e2c);scene.fog=new THREE.FogExp2(0x111e2c,.0025);
  const camera=new THREE.PerspectiveCamera(58,1,.1,900);
  const exterior=createPrometheum(THREE),interior=createPrometheum(THREE,{interior:true});scene.add(exterior.root,interior.root);interior.root.position.y=TOWER.deckY;
  scene.add(new THREE.HemisphereLight(0xd1e7ff,0x66422b,2.));const key=new THREE.DirectionalLight(0xffcf9d,2.8);key.position.set(50,120,35);scene.add(key);
  const fill=new THREE.DirectionalLight(0x6badff,1.2);fill.position.set(-50,65,-80);scene.add(fill);
  // Stylized, original illustrative skyline. Actual city placement requires map/collision review.
  const city=new THREE.Group();scene.add(city);
  const ground=new THREE.Mesh(new THREE.PlaneGeometry(900,900),new THREE.MeshStandardMaterial({color:0x121c21,roughness:1}));ground.rotation.x=-Math.PI/2;ground.position.y=-.1;city.add(ground);
  const geo=new THREE.BoxGeometry(1,1,1),mat=new THREE.MeshStandardMaterial({color:0x263543,roughness:.8});
  const windows=new THREE.MeshStandardMaterial({color:0x794b2a,emissive:0xc77a34,emissiveIntensity:.6});
  const blocks=[],lights=[];
  for(let x=-6;x<=6;x++)for(let z=-6;z<=6;z++){
    if(Math.abs(x)<2&&Math.abs(z)<2)continue;
    let h=9+((Math.abs(x*31+z*19)%29)*1.6),px=x*26,pz=z*26;
    blocks.push([px,h/2,pz,15,h,15]);
    for(let y=4;y<h;y+=6) lights.push([px,y,pz+7.52,10,.45,.12]);
  }
  function instances(list,material){let m=new THREE.InstancedMesh(geo,material,list.length),matrix=new THREE.Matrix4();list.forEach(([x,y,z,w,h,d],i)=>{matrix.makeScale(w,h,d);matrix.setPosition(x,y,z);m.setMatrixAt(i,matrix);});city.add(m);}
  instances(blocks,mat);instances(lights,windows);
  const platform=new THREE.GridHelper(390,15,0x324550,0x1b2935);platform.position.y=.01;city.add(platform);
  let mode='outside',player={...TOWER.spawn},yaw=0,pitch=0,angle=.67,zoom=132,selected=null;
  const keys=new Set();const mobile=matchMedia('(pointer: coarse)').matches;
  function resize(){const w=canvas.clientWidth,h=canvas.clientHeight;renderer.setSize(w,h,false);camera.aspect=w/Math.max(h,1);camera.updateProjectionMatrix();}
  addEventListener('resize',resize);resize();
  function change(next){mode=next;exterior.root.visible=next==='outside';interior.root.visible=next==='inside';keys.clear();selected=null;
    $('outside').setAttribute('aria-pressed',String(next==='outside'));$('inside').setAttribute('aria-pressed',String(next==='inside'));
    $('location').textContent=next==='inside'?'Level 72 · command observation deck':'Exterior · architectural preview';
    $('instructions').textContent=next==='inside'?'WASD / arrows to move · drag to look · E to inspect':'Drag to rotate · scroll to zoom';
    $('touch').hidden=next!=='inside'||!mobile;$('interact').hidden=true;
    if(next==='inside'){player={...TOWER.spawn};yaw=0;pitch=0;} else $('hint').textContent='Explore the exterior, then enter the command deck.';
  }
  $('outside').addEventListener('click',()=>change('outside'));$('inside').addEventListener('click',()=>change('inside'));change('outside');
  function inspect(){const station=nearbyStation(player);if(mode!=='inside'||!station)return;
    $('station-title').textContent=station.name;$('station-desc').textContent=station.desc;$('hint').textContent='Inspecting '+station.name;
    if(station.id==='proposals'){$('proposals').open=true;$('proposal-title').focus();}
  }
  $('interact').addEventListener('click',inspect);
  const move={'arrowup':'w','arrowdown':'s','arrowleft':'a','arrowright':'d'};
  addEventListener('keydown',e=>{if(e.target.matches?.('input,textarea,button,summary'))return;
    const k=move[e.key.toLowerCase()]??e.key.toLowerCase();if(mode==='inside'&&['w','a','s','d','e'].includes(k)){e.preventDefault();if(k==='e')inspect();else keys.add(k);}
  });
  addEventListener('keyup',e=>keys.delete(move[e.key.toLowerCase()]??e.key.toLowerCase()));addEventListener('blur',()=>keys.clear());
  document.querySelectorAll('[data-key]').forEach(b=>{
    const k=b.dataset.key;b.addEventListener('pointerdown',e=>{e.preventDefault();b.setPointerCapture(e.pointerId);keys.add(k);});
    for(const evt of ['pointerup','pointercancel','lostpointercapture'])b.addEventListener(evt,()=>keys.delete(k));
  });
  let dragging=null;
  canvas.addEventListener('pointerdown',e=>{dragging=[e.clientX,e.clientY];canvas.setPointerCapture(e.pointerId);});
  canvas.addEventListener('pointermove',e=>{if(!dragging)return;const dx=e.clientX-dragging[0],dy=e.clientY-dragging[1];dragging=[e.clientX,e.clientY];if(mode==='outside')angle-=dx*.008;else{yaw-=dx*.005;pitch=Math.max(-.8,Math.min(.8,pitch-dy*.004));}});
  for(const evt of ['pointerup','pointercancel','lostpointercapture'])canvas.addEventListener(evt,()=>dragging=null);
  canvas.addEventListener('wheel',e=>{if(mode==='outside'){e.preventDefault();zoom=Math.max(85,Math.min(200,zoom+e.deltaY*.1));}},{passive:false});
  let last=performance.now();
  renderer.setAnimationLoop(now=>{
    const dt=Math.min(.1,(now-last)/1000);last=now;
    if(mode==='outside'){camera.position.set(Math.sin(angle)*zoom,78+zoom*.23,Math.cos(angle)*zoom);camera.lookAt(0,46,0);}
    else{
      const f=Number(keys.has('w'))-Number(keys.has('s')),side=Number(keys.has('d'))-Number(keys.has('a'));
      player=stepPlayer(player,-Math.sin(yaw)*f+Math.cos(yaw)*side,-Math.cos(yaw)*f-Math.sin(yaw)*side,dt);
      camera.position.set(player.x,TOWER.deckY+1.72,player.z);camera.rotation.order='YXZ';camera.rotation.set(pitch,yaw,0);
      const station=nearbyStation(player);if(station!==selected){selected=station;$('interact').hidden=!station;$('hint').textContent=station?'Inspect '+station.name:'Walk toward an illuminated station.';}
    }
    renderer.render(scene,camera);
  });
  window.addEventListener('pagehide',e=>{if(!e.persisted){renderer.setAnimationLoop(null);exterior.dispose();interior.dispose();renderer.dispose();}},{once:true});
} catch(err){console.warn('Prometheum graphics unavailable',err?.message);$('fallback').hidden=false;$('outside').disabled=true;$('inside').disabled=true;}
