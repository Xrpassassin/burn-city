import {buildEstatesIslandScene} from '../../client/js/estates-island-scene.mjs';
import {planEstateYards} from '../../client/js/estates-yard-grid.mjs';
import {yardPiece,YARD_PIECE_IDS,yardPieceFootprint} from '../../client/js/estates-yard-assets.mjs';
import {createEstateYardEditor} from '../../client/js/estates-yard-editor.mjs';

const catalog=await fetch(new URL('../../client/data/estate-catalog.json',import.meta.url)).then(r=>r.json());
const yard=planEstateYards(buildEstatesIslandScene({catalog})).get('starter-01');
const level=3;
const fixture=[...yard.cells.values()].find(p=>p.level===0);
const editor=createEstateYardEditor({yard,level,defaults:[
  {id:'upgrade-planter',kind:'planter',x:fixture.x,z:fixture.z,rotation:0}
]});
const by=id=>document.getElementById(id);
const map=by('map'), ctx=map.getContext('2d'), size=20, x0=-16,z0=-15;
let cursor={x:fixture.x,z:fixture.z},lastStatus='';
const lights={block:'#63895a',brick:'#ae6849',ramp:'#aaa8a0',crate:'#a07946',hedge:'#448950',planter:'#9d724d',bench:'#90694b',fence:'#7f6e54',path:'#a8a49c','garden-table':'#b38b68'};

function name(kind){return yardPiece(kind).label;}
const buttons=Object.fromEntries(YARD_PIECE_IDS.map(id=>{
  const b=document.createElement('button');b.textContent=name(id);b.type='button';
  b.addEventListener('click',()=>{editor.choose(id);paint();});
  by('tray').append(b);return [id,b];
}));
function box(x,z,w,d,fill,stroke='#242c22',inset=0){
  const px=(x-x0)*size+inset,pz=(z-z0)*size+inset;
  ctx.fillStyle=fill;ctx.strokeStyle=stroke;ctx.lineWidth=1.5;
  ctx.fillRect(px,pz,w*size-inset*2,d*size-inset*2);
  ctx.strokeRect(px+.75,pz+.75,w*size-inset*2-1.5,d*size-inset*2-1.5);
}
function paint(){
  const s=editor.snapshot(),g=s.ghost;
  ctx.fillStyle='#141613';ctx.fillRect(0,0,map.width,map.height);
  for(const cell of yard.cells.values())box(cell.x,cell.z,1,1,cell.level>level?'#252822':cell.level?'#3f5339':'#4c6542');
  for(const p of s.props){
    const [w,d]=yardPieceFootprint(p.kind,p.rotation);
    box(p.x,p.z,w,d,lights[p.kind],p.id===s.selection?.id?'#ffe1a1':'#151912',2);
    ctx.fillStyle='#111';ctx.font='bold 11px system-ui';ctx.fillText(name(p.kind)[0],(p.x-x0)*size+6,(p.z-z0)*size+14);
  }
  if(g&&g.x!==null){
    const [w,d]=yardPieceFootprint(g.kind,g.rotation);
    box(g.x,g.z,w,d,g.valid?'#8deea1ad':'#f26963bd',g.valid?'#d2ffda':'#ffc4bf',1);
  }
  ctx.strokeStyle='#f4d18b';ctx.lineWidth=2;
  ctx.strokeRect((cursor.x-x0)*size+1,(cursor.z-z0)*size+1,size-2,size-2);
  for(const [id,b] of Object.entries(buttons))b.setAttribute('aria-pressed',String(g?.kind===id&&!g.editing));
  by('move').hidden=!s.selection||!!g;
  for(const id of ['confirm','rotate','cancel'])by(id).hidden=!g;
  by('remove').hidden=!s.canRemove;
  by('undo').hidden=!!g;by('redo').hidden=!!g;
  by('confirm').disabled=!g?.valid;by('confirm').textContent=g?.editing?'Confirm move':'Place';
  by('undo').disabled=!s.canUndo;by('redo').disabled=!s.canRedo;
  const list=by('owned');
  const currentOptions=[...list.options].slice(1).map(o=>o.value);
  if(s.props.map(p=>p.id).join('|')!==currentOptions.join('|')||!list.options.length){
    const option=(text,value='')=>new Option(text,value);
    list.replaceChildren(option('Select an item'),...s.props.map((p,i)=>option(name(p.kind)+' '+(i+1),p.id)));
  }
  list.value=s.selection?.id??'';list.disabled=!!g;
  const anchor=g&&g.x!==null?' ('+g.x+', '+g.z+')':'';
  const msg=g?(g.x===null?'Tap a square to preview '+name(g.kind)+'.':
    g.valid?name(g.kind)+anchor+' fits. '+(g.editing?'Confirm move':'Tap Place')+'.':
      name(g.kind)+anchor+' won’t fit. Pick clear, unlocked squares.'):
    s.selection?name(s.selection.kind)+' selected. Move it or choose another piece.':'Choose a piece or tap a placed item to edit it.';
  if(msg!==lastStatus){by('status').textContent=msg;lastStatus=msg;}
}
function tap(x,z){cursor={x,z};editor.tap(x,z);paint();}
map.addEventListener('click',e=>{
  const r=map.getBoundingClientRect();
  tap(x0+Math.floor((e.clientX-r.left)*map.width/r.width/size),z0+Math.floor((e.clientY-r.top)*map.height/r.height/size));
});
function nudge(dx,dz){
  const x=Math.max(x0,Math.min(x0+31,cursor.x+dx)),z=Math.max(z0,Math.min(z0+29,cursor.z+dz));
  cursor={x,z};
  if(editor.snapshot().ghost)editor.tap(x,z);
  paint();
}
map.addEventListener('keydown',e=>{
  const directions={ArrowUp:[0,-1],ArrowDown:[0,1],ArrowLeft:[-1,0],ArrowRight:[1,0]};
  if(directions[e.key]){e.preventDefault();nudge(...directions[e.key]);}
  else if(e.key==='Enter'||e.key===' '){e.preventDefault();tap(cursor.x,cursor.z);}
});
document.addEventListener('keydown',e=>{if(e.key==='Escape'){editor.cancel();paint();}});
for(const b of document.querySelectorAll('[data-step]'))b.addEventListener('click',()=>nudge(...b.dataset.step.split(',').map(Number)));
for(const id of ['move','rotate','confirm','cancel','remove','undo','redo'])by(id).addEventListener('click',()=>{
  if(id==='move'){
    const p=editor.snapshot().selection;
    if(p)cursor={x:p.x,z:p.z};
  }
  editor[id]();paint();
});
by('owned').addEventListener('change',e=>{editor.select(e.target.value);paint();});
by('zoom').addEventListener('click',e=>{e.target.setAttribute('aria-pressed',String(map.classList.toggle('zoom')));});
paint();
