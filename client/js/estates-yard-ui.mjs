import {createEstateYardEditor} from './estates-yard-editor.mjs';
import {yardPiece,YARD_PIECE_IDS,yardPieceFootprint} from './estates-yard-assets.mjs';
import {SHARED_YARD_LIMIT} from './estates-yard-zones.mjs';

export function mountEstateYardUI({yard,initial,save,onPreview,onClose}){
  const dialog=document.createElement('dialog');
  dialog.className='bc-estate-yard';
  dialog.setAttribute('aria-label','Edit yard');
  dialog.innerHTML=`<style>
    .bc-estate-yard{color:#fff0d9;background:#171b1b;border:1px solid #9f8558;border-radius:14px;
      width:min(690px,calc(100% - 24px));max-width:none;max-height:88dvh;box-sizing:border-box;padding:12px;
      font:14px system-ui;overflow:auto;overscroll-behavior:contain}
    .bc-estate-yard::backdrop{background:#090c10aa}
    .bc-estate-yard header,.bc-estate-yard footer,.bc-estate-yard nav{display:flex;gap:6px;flex-wrap:wrap;align-items:center}
    .bc-estate-yard header strong{flex:1;font-size:18px}
    .bc-estate-yard button,.bc-estate-yard select{box-sizing:border-box;min-height:44px;padding:6px 10px;color:inherit;
      background:#303a34;border:1px solid #786a53;border-radius:7px;font:inherit}
    .bc-estate-yard button:disabled{opacity:.45}
    .bc-estate-yard button[data-yard="clear"]{min-width:114px}
    .bc-estate-yard button[data-yard="duplicate"]{min-width:44px}
    .bc-estate-yard button[data-yard="undo"],.bc-estate-yard button[data-yard="redo"]{min-width:44px;font-size:20px}
    .bc-estate-yard button[data-yard="save"]{background:#714c22}
    .bc-estate-yard select{max-width:100%;min-width:0}
    .bc-estate-yard section{display:grid;gap:7px}
    .bc-estate-yard canvas{width:auto;max-width:100%;max-height:44dvh;display:block;margin:auto;touch-action:manipulation;outline-offset:2px}
    .bc-estate-yard p{margin:6px 0}
    @media(orientation:landscape) and (max-height:600px){
      .bc-estate-yard section{grid-template-columns:minmax(0,1fr) minmax(0,1fr);align-items:center}
      .bc-estate-yard canvas{max-height:64dvh}
    }
  </style><header><strong>Edit yard</strong><button type="button" data-yard="close">Close</button></header>
  <section><canvas data-yard="map" tabindex="0" aria-label="Yard map. Arrow keys move the cursor; Enter selects a square."></canvas>
  <div><p data-yard="info"></p><nav><select aria-label="Choose building piece" data-yard="piece"></select>
  <select aria-label="Select placed item" data-yard="items"></select></nav>
  <p role="status" aria-live="polite" data-yard="notice"></p>
  <nav><button type="button" data-yard="west" aria-label="Move cursor left">←</button><button type="button" data-yard="north" aria-label="Move cursor up">↑</button>
  <button type="button" data-yard="south" aria-label="Move cursor down">↓</button><button type="button" data-yard="east" aria-label="Move cursor right">→</button><button type="button" data-yard="select">Select square</button></nav>
  <footer><button type="button" data-yard="move">Move</button><button type="button" data-yard="duplicate">Copy</button><button type="button" data-yard="rotate">Rotate</button>
  <button type="button" data-yard="confirm">Place</button><button type="button" data-yard="remove">Remove</button>
  <button type="button" data-yard="cancel">Cancel preview</button><button type="button" data-yard="undo" aria-label="Undo" title="Undo">↶</button>
  <button type="button" data-yard="redo" aria-label="Redo" title="Redo">↷</button>
  <button type="button" data-yard="clear">Clear lot</button><button type="button" data-yard="discard" hidden>Discard edits</button>
  <button type="button" data-yard="save">Save yard</button></footer></div></section>`;
  const get=id=>dialog.querySelector('[data-yard="'+id+'"]');
  const level=initial.level,editor=createEstateYardEditor({yard,level,placed:initial.props});
  let revision=initial.revision,lastSaved=JSON.stringify(initial.props),busy=false,closed=false,notice='',confirmClose=false,confirmClear=false;
  const cells=[...yard.cells.values()],first=cells.find(c=>c.level<=level);
  let cursor={x:first.x,z:first.z},listKey=null;
  const x0=Math.min(...cells.map(c=>c.x)),z0=Math.min(...cells.map(c=>c.z));
  const width=Math.max(...cells.map(c=>c.x))-x0+1,depth=Math.max(...cells.map(c=>c.z))-z0+1;
  const size=18,map=get('map'),ctx=map.getContext('2d');
  map.width=width*size;map.height=depth*size;
  const opt=(label,value)=>new Option(label,value);
  get('piece').append(opt('Choose a piece',''),...YARD_PIECE_IDS.map(id=>opt(yardPiece(id).label,id)));
  const filled=(x,z,w,d,fill,inset=0)=>{
    ctx.fillStyle=fill;ctx.fillRect((x-x0)*size+inset,(z-z0)*size+inset,w*size-inset*2,d*size-inset*2);
  };
  function paint(){
    const s=editor.snapshot(),g=s.ghost;
    const dirty=lastSaved!==JSON.stringify(s.draft.placed);
    ctx.fillStyle='#101715';ctx.fillRect(0,0,map.width,map.height);
    for(const c of cells)filled(c.x,c.z,1,1,c.level>level?'#353432':c.level?'#436347':'#567c52',1);
    for(const p of s.props){const [w,d]=yardPieceFootprint(p.kind,p.rotation);
      filled(p.x,p.z,w,d,s.selection?.id===p.id?'#f5d08d':'#b98760',2);}
    if(g&&g.x!==null){const [w,d]=yardPieceFootprint(g.kind,g.rotation);filled(g.x,g.z,w,d,g.valid?'#8efcbd':'#ff8879',3);}
    ctx.strokeStyle='#fbeac3';ctx.lineWidth=2;ctx.strokeRect((cursor.x-x0)*size+1,(cursor.z-z0)*size+1,size-2,size-2);
    const k=s.props.map(p=>p.id+':'+p.kind).join(',');
    if(k!==listKey){
      get('items').replaceChildren(opt('Placed items',''),...s.props.map((p,i)=>opt((i+1)+'. '+yardPiece(p.kind).label,p.id)));
      listKey=k;
    }
    get('items').value=s.selection?.id??'';get('items').disabled=busy||!!g;
    get('piece').value=g&&!g.editing?g.kind:'';get('piece').disabled=busy||s.props.length>=SHARED_YARD_LIMIT;
    for(const id of ['west','north','south','east','select','close'])get(id).disabled=busy;
    get('confirm').textContent=g?.editing?'Confirm move':'Place';
    const actions={move:!!s.selection&&!g,duplicate:s.canDuplicate&&s.props.length<SHARED_YARD_LIMIT,rotate:!!g,confirm:!!g?.valid,remove:s.canRemove,cancel:!!g,undo:s.canUndo,redo:s.canRedo,
      discard:confirmClose,save:dirty&&!g};
    for(const [id,allow] of Object.entries(actions))get(id).disabled=busy||!allow;
    get('discard').hidden=!confirmClose;
    get('clear').disabled=busy||!!g||!s.draft.placed.length;
    get('clear').textContent=confirmClear?'Confirm clear':'Clear lot';
    get('info').textContent=s.props.length+' / '+SHARED_YARD_LIMIT+' pieces · Yard level '+level;
    const selectionHint=s.canDuplicate?(s.props.length<SHARED_YARD_LIMIT?'Item selected. Move, copy, or remove it.':
      'Yard is full. Move or remove this item; remove a piece before copying.'):'Item selected. Move it.';
    get('notice').textContent=notice||(g?(g.x===null?'Tap a square to preview.':g.valid?'This piece fits.':"This piece doesn’t fit here."):
      s.selection?selectionHint:'Choose a piece or tap a placed item. Saved yards are visible to visitors.');
    onPreview(g,s.props);
  }
  const redraw=()=>{notice='';confirmClose=false;confirmClear=false;paint();};
  get('clear').onclick=()=>{
    if(busy)return;
    if(!confirmClear){
      confirmClear=true;confirmClose=false;
      notice='Clear all placed yard items? Your house and upgrades stay. Tap Confirm clear to continue.';
      paint();return;
    }
    if(!editor.clearPlaced())return;
    confirmClear=false;
    notice='Yard cleared in this draft. Tap Undo ↶ to put everything back, or Save yard to publish.';
    paint();
  };
  function tap(x,z){if(busy)return;cursor={x,z};editor.tap(x,z);redraw();}
  function step(dx,dz){
    if(busy)return;const x=Math.max(x0,Math.min(x0+width-1,cursor.x+dx)),z=Math.max(z0,Math.min(z0+depth-1,cursor.z+dz));
    if(editor.snapshot().ghost)tap(x,z);else{cursor={x,z};redraw();}
  }
  map.onclick=e=>{const r=map.getBoundingClientRect();tap(x0+Math.floor((e.clientX-r.left)/r.width*width),z0+Math.floor((e.clientY-r.top)/r.height*depth));};
  const dirs={west:[-1,0],east:[1,0],north:[0,-1],south:[0,1]};
  for(const [id,delta] of Object.entries(dirs))get(id).onclick=()=>step(...delta);
  get('select').onclick=()=>tap(cursor.x,cursor.z);
  map.onkeydown=e=>{
    const dir={ArrowLeft:'west',ArrowRight:'east',ArrowUp:'north',ArrowDown:'south'}[e.key];
    if(dir||e.key==='Enter'||e.key===' '){e.preventDefault();e.stopPropagation();if(dir)step(...dirs[dir]);else tap(cursor.x,cursor.z);}
  };
  get('piece').onchange=e=>{if(e.target.value)editor.choose(e.target.value);else editor.cancel();redraw();};
  get('items').onchange=e=>{editor.select(e.target.value);redraw();};
  get('duplicate').onclick=()=>{
    const s=editor.snapshot();
    if(busy||s.props.length>=SHARED_YARD_LIMIT||!editor.duplicate())return;
    cursor={x:s.selection.x,z:s.selection.z};
    confirmClose=false;confirmClear=false;notice='Tap a square to preview your copy. Rotate if needed, then Place.';
    paint();
  };
  for(const id of ['move','rotate','confirm','remove','cancel','undo','redo'])get(id).onclick=()=>{
    if(id==='move'){const p=editor.snapshot().selection;if(p)cursor={x:p.x,z:p.z};}
    editor[id]();redraw();
  };
  const close=()=>{if(closed)return;closed=true;dialog.close();dialog.remove();onClose();};
  const requestClose=()=>{
    if(busy)return;
    confirmClear=false;
    if(lastSaved===JSON.stringify(editor.snapshot().draft.placed))close();
    else{confirmClose=true;notice='Save your yard or discard the unsaved edits.';paint();}
  };
  get('close').onclick=requestClose;get('discard').onclick=close;
  dialog.oncancel=e=>{e.preventDefault();requestClose();};
  get('save').onclick=async()=>{
    const props=editor.snapshot().draft.placed;confirmClear=false;busy=true;notice='Saving yard…';paint();
    try{const result=await save({version:initial.version,revision,props});
      if(closed)return;revision=result.revision;lastSaved=JSON.stringify(result.props);confirmClose=false;notice='Yard saved. Visitors can see it.';
    }catch(e){if(!closed)notice=e.message||'Could not save. Try again.';}
    finally{busy=false;if(!closed)paint();}
  };
  document.body.append(dialog);dialog.showModal();paint();
  return {close};
}
