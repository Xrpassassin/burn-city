import {issuedEstateLotVisibility,visibleEstateBlock} from './estates-expansion-visibility.mjs';
import {describeCedarRequest,previewCedarRequest} from './estates-expansion-cedar-request.mjs';
import {cedarYardFor} from './estates-expansion-cedar-yards.mjs';
import {previewEstateExpansion, ESTATE_TIER_LIMIT} from './estates-expansion-layout.mjs';
import {nextCedarSurvey} from './estates-expansion-frontier.mjs';
const SCENARIOS=Object.freeze({
 cedar:Object.freeze({trailer:160}),
 mixed:Object.freeze({trailer:1000,apartment:43,starter:90,family:46,mansion:44}),
 trailers:Object.freeze({trailer:1000}),
 homes:Object.freeze({starter:400,family:320,mansion:180})
});
const locale=new Intl.NumberFormat('en-US'),$=id=>document.getElementById(id);
let current=null;
export const getEstatesExpansionPreviewState=()=>current;
const planEvent=plan=>document.dispatchEvent(new CustomEvent('estate-expansion-preview-plan',{detail:{plan}}));
async function start(){
 if(new URLSearchParams(location.search).get('preview')!=='1')return;
 const gate=$('estate-preview-gate');gate.textContent='Loading the read-only district plan…';
 let catalog;
 try {
  const response=await fetch('./data/estate-catalog.json',{cache:'no-cache'});
  if(!response.ok)throw Error('catalog unavailable');
  catalog=await response.json();
 }catch{gate.textContent='The planning catalog could not be loaded. Existing Estates are unaffected.';return;}
 const scenario=$('estate-preview-scenario'),picker=$('estate-preview-district'),summary=$('estate-preview-summary'),blockStatus=$('estate-preview-block');
 const prev=$('estate-preview-prev'),next=$('estate-preview-next'),viewport=$('estate-preview-viewport'),fallback=$('estate-preview-fallback');
 const mode=$('estate-preview-visibility'),demoSettled=$('estate-preview-settled');
 const requestPanel=$('cedar-request'),requestQuantity=$('cedar-request-quantity'),requestResult=$('cedar-request-result');
 let issuedDemoIds=[];
 let cedarTotal=SCENARIOS.cedar.trailer;
 const surveyButton=$('estate-preview-survey'),surveyStatus=$('estate-preview-survey-status');
 function showCedarRequest(){
  if(!current||!requestPanel)return;
  const report=previewCedarRequest(current,issuedDemoIds,requestQuantity.valueAsNumber);
  requestPanel.hidden=!report.surveyed;
  requestResult.textContent=report.surveyed?describeCedarRequest(report,locale):'';
 }
 requestQuantity?.addEventListener('input',showCedarRequest);
 let districtIndex=0,blockIndex=0,frame=0,stage=null,shownBlock=null,visible=()=>false;
 function chooseVisibility(){
  const max=current.properties.length,input=Number(demoSettled?.value??0);
  const count=Number.isSafeInteger(input)?Math.max(0,Math.min(max,input)):0;
  if(demoSettled){demoSettled.max=String(max);demoSettled.value=String(count);demoSettled.disabled=mode?.value==='planning';}
  // Scenario count illustrates arbitrary batch sizes only; a real public map
  // must use the exact IDs of fully issued titles from the game server.
  issuedDemoIds=current.properties.slice(0,count).map(p=>p.id);
  visible=mode?.value==='planning'?()=>true:issuedEstateLotVisibility(issuedDemoIds);
  showCedarRequest();
  summary.textContent=locale.format(catalog.properties.length)+' existing homes unchanged · '+
    locale.format(mode?.value==='planning'?max:count)+(mode?.value==='planning'?' surveyed parcels':' settled demo parcels visible');
  if(stage){stage.preview.dispose();stage.preview=stage.makePreview({expansion:current});}
  jump();
 }
 const yardPanel=$('cedar-yard'),yardLot=$('cedar-yard-lot'),yardLevel=$('cedar-yard-level'),yardMap=$('cedar-yard-map');
 function showYard(){
  if(!shownBlock?.cedar||!yardMap)return;
  const lot=shownBlock.lots.find(p=>p.propertyId===yardLot.value);if(!lot)return;
  const g=cedarYardFor(shownBlock,lot.propertyId,current.connectorRoads),[, ,cells]=g.row;
  const {width:w,depth:d}=lot.dimensions,home=lot.buildingFootprint,v=shownBlock.cedar.driveways.find(v=>v.propertyId===lot.propertyId);
  const rect=(x,y,width,height,fill,cls)=>{
   const n=document.createElementNS('http://www.w3.org/2000/svg','rect');
   for(const [k,val] of Object.entries({x,y,width,height,fill,...(cls&&{class:cls})}))n.setAttribute(k,String(val));
   return n;
  };
  const until=Number(yardLevel.value),nodes=[rect(-w/2,-d/2,w,d,'#263730')];
  let count=0;
  for(let i=0;i<cells.length;i+=3){
   if(cells[i+2]>until)continue;
   count++;nodes.push(rect(cells[i]-.48,cells[i+1]-.48,.96,.96,'#76c094','buildable-cell'));
  }
  const ox=lot.position.x,left=Math.max(-w/2,Math.min(v.x1,v.x2)-ox),right=Math.min(w/2,Math.max(v.x1,v.x2)-ox);
  nodes.push(rect(left,-v.width/2,right-left,v.width,'#7e8994'),rect(-home.width/2,-home.depth/2,home.width,home.depth,'#e3bb84'));
  yardMap.replaceChildren(...nodes);
  $('cedar-yard-count').textContent=lot.propertyId+' · '+count+' buildable cells';
 }
 yardLot?.addEventListener('change',showYard);
 yardLevel?.addEventListener('change',showYard);
 function jump(){
  const district=current?.districts[districtIndex],planned=district?.blocks[blockIndex];if(!planned)return;
  const block=visibleEstateBlock(planned,visible);
  blockStatus.textContent=district.label+' · block '+(blockIndex+1)+' of '+district.blocks.length+' · '+block.lots.length+' visible lots';
  prev.disabled=blockIndex===0;next.disabled=blockIndex>=district.blocks.length-1;
  shownBlock=planned;
  if(yardPanel){
   yardPanel.hidden=!block.cedar||block.lots.length===0;
   if(!yardPanel.hidden){
    const last=yardLot.value;
    yardLot.replaceChildren(...block.lots.map(p=>new Option(p.address,p.propertyId)));
    if(block.lots.some(p=>p.propertyId===last))yardLot.value=last;
    showYard();
   }else{
    yardLot.replaceChildren();yardMap.replaceChildren();$('cedar-yard-count').textContent='';
   }
  }
  if(!stage)return;
  const {x,z}=block.terrain.position;
  stage.camera.position.set(x+71,74,z+100);stage.controls.target.set(x,0,z);
  stage.controls.update();stage.preview.update({x,z},{district:district.id});
 }
 function createPlan(firstBlock=0,showSurvey=false){
  const isCedar=scenario.value==='cedar';
  current=previewEstateExpansion(catalog,isCedar?{trailer:cedarTotal}:(SCENARIOS[scenario.value]??SCENARIOS.mixed));
  if(surveyButton){surveyButton.hidden=!isCedar;surveyButton.disabled=!isCedar||cedarTotal>=ESTATE_TIER_LIMIT;}
  districtIndex=0;blockIndex=Math.min(firstBlock,Math.max(0,(current.districts[0]?.blocks.length??1)-1));
  picker.replaceChildren(...current.districts.map(d=>new Option(d.label+' · '+locale.format(d.total)+' total',d.id)));
  chooseVisibility();
  // Survey geometry is informational: do not add it to even the mock cart.
  if(!showSurvey)planEvent(current);
 }
 scenario.addEventListener('change',()=>{cedarTotal=SCENARIOS.cedar.trailer;if(surveyStatus)surveyStatus.textContent='';createPlan();});
 surveyButton?.addEventListener('click',()=>{
  if(cedarTotal>=ESTATE_TIER_LIMIT)return;
  const survey=nextCedarSurvey(cedarTotal,0,Math.min(150,ESTATE_TIER_LIMIT-cedarTotal));
  if(!survey)return;
  cedarTotal=survey.proposedTotal;
  if(surveyStatus)surveyStatus.textContent=locale.format(survey.added)+' additional surveyed lots. Existing lots and streets stay put. Surveyed land is not held or for sale.';
  createPlan(survey.firstBlockIndex,true);
 });
 mode?.addEventListener('change',chooseVisibility);
 demoSettled?.addEventListener('change',chooseVisibility);
 picker.addEventListener('change',()=>{districtIndex=picker.selectedIndex;blockIndex=0;jump();});
 prev.onclick=()=>{if(blockIndex>0){blockIndex--;jump();}};
 next.onclick=()=>{if(blockIndex<current.districts[districtIndex].blocks.length-1){blockIndex++;jump();}};
 $('estate-preview-content').hidden=false;gate.hidden=true;createPlan();
 try{
  const [T,{OrbitControls},{createEstatesExpansionRenderer}]=await Promise.all([
   import('three'),import('three/addons/controls/OrbitControls.js'),import('./estates-expansion-renderer.mjs')
  ]);
  const renderer=new T.WebGLRenderer({antialias:true,powerPreference:'low-power'});
  renderer.setPixelRatio(Math.min(1.45,window.devicePixelRatio||1));
  const scene=new T.Scene();
  scene.background=new T.Color(0x799fa6);scene.fog=new T.FogExp2(0x799fa6,.0022);
  scene.add(new T.HemisphereLight(0xf2f8ff,0x806b55,2.15));
  const sun=new T.DirectionalLight(0xffe6bc,2);sun.position.set(-70,100,50);scene.add(sun);
  const ground=new T.Mesh(new T.PlaneGeometry(7000,7000),new T.MeshStandardMaterial({color:0x426670,roughness:.5}));
  ground.rotation.x=-Math.PI/2;ground.position.y=-.25;scene.add(ground);
  renderer.domElement.setAttribute('aria-hidden','true');viewport.append(renderer.domElement);
  const camera=new T.PerspectiveCamera(51,1,.2,850);
  const controls=new OrbitControls(camera,renderer.domElement);
  controls.enableDamping=true;controls.minDistance=20;controls.maxDistance=205;controls.maxPolarAngle=Math.PI*.47;
  const makePreview=({expansion})=>createEstatesExpansionRenderer({THREE:T,scene,expansion,preview:true,maxBlocks:innerWidth<600?2:4,isLotVisible:visible});
  stage={renderer,scene,camera,controls,makePreview,preview:makePreview({expansion:current})};
  const resize=()=>{
   const w=viewport.clientWidth,h=viewport.clientHeight;if(!w||!h)return;
   renderer.setSize(w,h,false);camera.aspect=w/h;camera.updateProjectionMatrix();
  };
  const sizes=new ResizeObserver(resize);sizes.observe(viewport);resize();jump();
  const tick=()=>{frame=requestAnimationFrame(tick);if(document.hidden)return;
   controls.update();stage.preview.update(controls.target,{district:current.districts[districtIndex].id});renderer.render(scene,camera);
  };
  tick();
  window.addEventListener('pagehide',()=>{
   cancelAnimationFrame(frame);sizes.disconnect();controls.dispose();stage.preview.dispose();
   ground.geometry.dispose();ground.material.dispose();renderer.dispose();
  },{once:true});
 }catch(error){console.warn('Estates planning preview renderer unavailable',error);fallback.hidden=false;}
}
if(typeof document!=='undefined')void start();
