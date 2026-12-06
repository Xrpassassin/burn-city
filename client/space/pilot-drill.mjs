const SVG = 'http://www.w3.org/2000/svg';
const vec = (name,attrs,parent) => {
  const e=document.createElementNS(SVG,name);
  for(const [k,v] of Object.entries(attrs))e.setAttribute(k,v);
  parent?.append(e);return e;
};
const html=(name,cls,text)=>{const e=document.createElement(name);e.className=cls;if(text)e.textContent=text;return e;};
const css=`
body.bc-core-drill #bcSpaceHud .top,body.bc-core-drill #bcSpaceHud .bot,body.bc-core-drill #bcSpRoam{display:none!important}
#bcCoreDrill[hidden]{display:none!important}
#bcCoreDrill{position:fixed;inset:0;z-index:54;background:radial-gradient(ellipse at center,#09162580,#07101ced 75%);
  display:grid;align-content:center;justify-items:center;gap:8px;padding:max(10px,env(safe-area-inset-top)) 11px max(10px,env(safe-area-inset-bottom));
  color:#edf8fb;font:600 13px/1.33 system-ui;box-sizing:border-box;}
#bcCoreDrill h2{margin:0;font-size:clamp(18px,4vw,27px);text-align:center;letter-spacing:.025em}
#bcCoreDrill p{margin:0;text-align:center}
#bcCoreDrill .cd-eyebrow{color:#92d6c9;letter-spacing:.16em;font:800 10px/1.15 system-ui}
#bcCoreDrill .cd-reticle{display:block;width:min(370px,81vw,51dvh);height:auto;aspect-ratio:1;border:1px solid #6e999d;border-radius:20px;
  background:radial-gradient(circle,#152a35ec,#071420ec);touch-action:none;cursor:crosshair;user-select:none;box-shadow:0 0 27px #02070b99;}
#bcCoreDrill .cd-readout{display:grid;width:min(370px,90vw);grid-template-columns:1fr 1fr;gap:6px 12px}
#bcCoreDrill .cd-readout span{font-size:11px;color:#c1d4dc;}
#bcCoreDrill progress{display:block;width:100%;height:9px;accent-color:#82e0c6}
#bcCoreDrill progress.cd-risk{accent-color:#fac27d}
#bcCoreDrill button{min-height:44px;padding:8px 18px;border-radius:8px;border:1px solid #97dbd7;background:#0d2634;color:#f0fcff;font:inherit;touch-action:manipulation}
#bcCoreDrill button:focus-visible{outline:2px solid #e8ffef;outline-offset:2px}
#bcCoreDrill .cd-state{font:750 12px system-ui;color:#a9ead6}
#bcCoreDrill[data-warning="true"] .cd-state{color:#ffc07e}
#bcCoreDrill .cd-help{color:#c1d4dc;font-size:12px;max-width:42ch}
@media(max-height:460px) and (orientation:landscape){
 #bcCoreDrill{gap:4px;grid-template-columns:minmax(150px,55vh) minmax(0,43vw);grid-template-rows:repeat(7,auto);justify-content:center;align-items:center}
 #bcCoreDrill .cd-reticle{grid-column:1;grid-row:1/8;width:min(50vh,36vw)}
 #bcCoreDrill > :not(.cd-reticle){grid-column:2;max-width:100%}
}
`;
export function createDrillHud(onRetract) {
  const style=html('style','');style.textContent=css;document.head.append(style);
  const hud=html('section','');hud.id='bcCoreDrill';hud.hidden=true;
  hud.setAttribute('role','dialog');hud.setAttribute('aria-modal','true');hud.setAttribute('aria-labelledby','bcDrillTitle');
  const eye=html('p','cd-eyebrow','CORE DRILL / ANCHORED'),title=html('h2','');title.id='bcDrillTitle';
  const target=vec('svg',{viewBox:'0 0 300 300',class:'cd-reticle',role:'img','aria-label':'Drill reticle and safe cutting area'});
  vec('path',{d:'M 30 150 H 270 M 150 30 V 270',stroke:'#385965','stroke-width':1,'stroke-dasharray':'3 7'},target);
  for(const r of [42,76,113]) vec('circle',{cx:150,cy:150,r,fill:'none',stroke:'#385965','stroke-width':1,'stroke-dasharray':r===113?'2 7':'4 5'},target);
  const safe=vec('circle',{cx:150,cy:150,r:70,fill:'#36a68a22',stroke:'#8ee7c2','stroke-width':2},target);
  const tool=vec('g',{},target);
  vec('circle',{r:10,fill:'#102639',stroke:'#f0fcff','stroke-width':2},tool);
  vec('path',{d:'M -17 0 H -7 M 7 0 H 17 M 0 -17 V -7 M 0 7 V 17',stroke:'#f0fcff','stroke-width':2},tool);
  vec('circle',{r:3,fill:'#ffdb9d'},tool);
  const marks=html('div','cd-readout');
  const depthText=html('span',''),integrityText=html('span','');
  const depth=html('progress',''),integrity=html('progress','cd-risk');
  for(const [title,bar,caption] of [['Depth',depth,depthText],['Stability',integrity,integrityText]]){
    bar.max=100;bar.setAttribute('aria-label',title);const box=html('div','');box.append(caption,bar);marks.append(box);
  }
  const readout=html('p','cd-state','');const help=html('p','cd-help',matchMedia('(pointer: coarse)').matches
    ?'Drag inside the scope to counter the drift. Stay in the ring before the rock fractures.'
    :'WASD, arrows or drag to correct the drill. Keep it in the ring; Esc retracts.');
  const retract=html('button','','Retract drill');retract.type='button';
  hud.append(eye,title,target,marks,readout,help,retract);document.body.append(hud);
  const pressed=new Set(),controlled=new Set(['w','a','s','d','arrowup','arrowdown','arrowleft','arrowright']);
  let drag=null,last='',priorFocus=null;
  const clear=()=>{pressed.clear();drag=null;};
  const on=(...ks)=>Number(ks.some(k=>pressed.has(k)));
  retract.addEventListener('click',onRetract);
  addEventListener('keydown',e=>{
    if(hud.hidden || e.altKey || e.metaKey || e.ctrlKey)return;
    if(e.key==='Escape'){e.preventDefault();e.stopImmediatePropagation();onRetract();return;}
    if(e.key==='Tab'){e.preventDefault();retract.focus();return;}
    const k=e.key.toLowerCase();if(!controlled.has(k))return;
    e.preventDefault();e.stopImmediatePropagation();pressed.add(k);
  },true);
  addEventListener('keyup',e=>pressed.delete(e.key.toLowerCase()),true);
  addEventListener('blur',clear);
  document.addEventListener('visibilitychange',()=>{if(document.hidden)clear();});
  target.addEventListener('pointerdown',e=>{
    if(hud.hidden||drag||(e.pointerType==='mouse'&&e.button!==0))return;
    e.preventDefault();const size=target.getBoundingClientRect().width;
    drag={id:e.pointerId,sx:e.clientX,sy:e.clientY,dx:0,dy:0,range:Math.max(27,size*.245)};
    try{target.setPointerCapture(e.pointerId);}catch{}
  });
  target.addEventListener('pointermove',e=>{
    if(e.pointerId!==drag?.id)return;
    const x=(e.clientX-drag.sx)/drag.range,y=(e.clientY-drag.sy)/drag.range;
    const d=Math.max(1,Math.hypot(x,y));drag.dx=x/d;drag.dy=y/d;
  });
  for(const ev of ['pointerup','pointercancel','lostpointercapture'])target.addEventListener(ev,e=>{if(e.pointerId===drag?.id)drag=null;});
  return {
    open(name){clear();last='';priorFocus=document.activeElement;title.textContent=name;hud.hidden=false;document.body.classList.add('bc-core-drill');retract.focus({preventScroll:true});},
    close(){clear();hud.hidden=true;document.body.classList.remove('bc-core-drill');if(priorFocus instanceof HTMLElement)priorFocus.focus({preventScroll:true});priorFocus=null;},
    input(){
      const x=on('d','arrowright')-on('a','arrowleft'),y=on('s','arrowdown')-on('w','arrowup');
      const scale=Math.max(1,Math.hypot(x,y));
      return drag ? {x:drag.dx,y:drag.dy} : {x:x/scale,y:y/scale};
    },
    render(s,loadable){
      const warning=Math.hypot(s.x,s.y)>s.radius;
      hud.dataset.warning=String(warning);safe.setAttribute('r',s.radius*96);
      safe.setAttribute('stroke',warning?'#ffb26e':'#8ee7c2');
      tool.setAttribute('transform',`translate(${(150+s.x*96).toFixed(2)} ${(150+s.y*96).toFixed(2)})`);
      const a=Math.round(s.depth*100),b=Math.round(s.integrity*100);
      const state=warning?'Strain rising. Correct toward center.':'Cutting · '+(a<33?'surface seam':a<70?'deep seam':'core approach');
      const msg=`${state} · ${loadable} ore on the line`;
      if(last!==msg){last=msg;readout.textContent=msg;}
      if(depth.value!==a){depth.value=a;depthText.textContent=`Depth ${a}%`;}
      if(integrity.value!==b){integrity.value=b;integrityText.textContent=`Rock integrity ${b}%`;}
      const btn=loadable>0?`Retract & keep ${loadable} ore`:'Retract drill';
      if(retract.textContent!==btn)retract.textContent=btn;
    }
  };
}
