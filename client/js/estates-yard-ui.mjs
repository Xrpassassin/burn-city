import {createEstateYardEditor} from './estates-yard-editor.mjs';
import {yardPiece,YARD_PIECE_IDS,yardPieceFootprint} from './estates-yard-assets.mjs';
import {SHARED_YARD_LIMIT} from './estates-yard-zones.mjs';

const cloneMoves=list=>Array.isArray(list)?list.map(m=>({id:m.id,x:m.x,z:m.z,rotation:m.rotation})):[];
const rotSize=(w,d,rotation)=>rotation%180===0?[w,d]:[d,w];
const sameMoves=(a,b)=>JSON.stringify(a)===JSON.stringify(b);

export function mountEstateYardUI({yard,initial,save,onPreview,onClose}){
  const dialog=document.createElement('dialog');
  dialog.className='bc-estate-yard';
  dialog.setAttribute('aria-label','Edit yard');
  dialog.innerHTML='<style>'
    +'.bc-estate-yard{color:#fff0d9;background:#171b1b;border:1px solid #9f8558;border-radius:14px;'
    +'width:min(720px,calc(100% - 16px));max-width:none;max-height:90dvh;box-sizing:border-box;padding:12px;'
    +'font:14px system-ui;overflow:auto;overscroll-behavior:contain}'
    +'.bc-estate-yard::backdrop{background:#090c10aa}'
    +'.bc-estate-yard header,.bc-estate-yard footer,.bc-estate-yard nav{display:flex;gap:6px;flex-wrap:wrap;align-items:center}'
    +'.bc-estate-yard header strong{flex:1;font-size:18px}'
    +'.bc-estate-yard button,.bc-estate-yard select{box-sizing:border-box;min-height:44px;padding:6px 10px;color:inherit;'
    +'background:#303a34;border:1px solid #786a53;border-radius:7px;font:inherit;cursor:pointer}'
    +'.bc-estate-yard button:disabled{opacity:.45;cursor:default}'
    +'.bc-estate-yard button[data-yard="clear"]{min-width:114px}'
    +'.bc-estate-yard button[data-yard="duplicate"]{min-width:44px}'
    +'.bc-estate-yard button[data-yard="undo"],.bc-estate-yard button[data-yard="redo"]{min-width:44px;font-size:20px}'
    +'.bc-estate-yard button[data-yard="save"]{background:#714c22;border-color:#c89a56;font-weight:600}'
    +'.bc-estate-yard button[data-yard="confirm"]:not(:disabled){background:#245940;border-color:#81ffc1}'
    +'.bc-estate-yard button[data-yard="reset-upgrade"]{background:#4a3b26;border-color:#d8b36a}'
    +'.bc-estate-yard select{max-width:100%;min-width:0;flex:1 1 180px}'
    +'.bc-estate-yard section{display:grid;gap:8px}'
    +'.bc-estate-yard canvas{width:auto;max-width:100%;max-height:44dvh;display:block;margin:auto;touch-action:manipulation;outline-offset:2px;border-radius:6px}'
    +'.bc-estate-yard p{margin:4px 0}'
    +'.bc-estate-yard .legend{display:flex;gap:10px;flex-wrap:wrap;font-size:12px;color:#d6ceb8;justify-content:center}'
    +'.bc-estate-yard .legend span{display:inline-flex;align-items:center;gap:4px}'
    +'.bc-estate-yard .legend i{display:inline-block;width:11px;height:11px;border-radius:2px}'
    +'@media(orientation:landscape) and (max-height:600px){'
    +'.bc-estate-yard section{grid-template-columns:minmax(0,1fr) minmax(0,1fr);align-items:center}'
    +'.bc-estate-yard canvas{max-height:64dvh}}'
    +'</style><header><strong>Edit yard</strong><button type="button" data-yard="close">Close</button></header>'
    +'<section><div><canvas data-yard="map" tabindex="0" aria-label="Yard map. Arrow keys move the cursor; Enter selects a square."></canvas>'
    +'<div class="legend" aria-hidden="true"><span><i style="background:#567c52"></i>Base</span><span><i style="background:#436347"></i>Unlocked</span><span><i style="background:#353432"></i>Locked</span><span><i style="background:#b98760"></i>Placed</span><span><i style="background:#d9a63c"></i>Upgrade</span><span><i style="background:#8efcbd"></i>Valid</span><span><i style="background:#ff8879"></i>Blocked</span></div></div>'
    +'<div><p data-yard="info"></p><nav><select aria-label="Choose building piece" data-yard="piece"></select>'
    +'<select aria-label="Select placed item" data-yard="items"></select></nav>'
    +'<p role="status" aria-live="polite" data-yard="notice"></p>'
    +'<nav><button type="button" data-yard="west" aria-label="Move cursor left">←</button><button type="button" data-yard="north" aria-label="Move cursor up">↑</button>'
    +'<button type="button" data-yard="south" aria-label="Move cursor down">↓</button><button type="button" data-yard="east" aria-label="Move cursor right">→</button><button type="button" data-yard="select">Select square</button></nav>'
    +'<footer><button type="button" data-yard="move">Move</button><button type="button" data-yard="duplicate">Copy</button><button type="button" data-yard="rotate">Rotate</button>'
    +'<button type="button" data-yard="confirm">Place</button><button type="button" data-yard="remove">Remove</button>'
    +'<button type="button" data-yard="reset-upgrade" hidden>Reset upgrade</button>'
    +'<button type="button" data-yard="cancel">Cancel preview</button><button type="button" data-yard="undo" aria-label="Undo" title="Undo">↶</button>'
    +'<button type="button" data-yard="redo" aria-label="Redo" title="Redo">↷</button>'
    +'<button type="button" data-yard="clear">Clear lot</button><button type="button" data-yard="discard" hidden>Discard edits</button>'
    +'<button type="button" data-yard="save">Save yard</button></footer></div></section>';
  const get=id=>dialog.querySelector('[data-yard="'+id+'"]');
  const level=initial.level,editor=createEstateYardEditor({yard,level,placed:initial.props});
  const upgradeDefaults=Array.isArray(initial.upgradeDefaults)?initial.upgradeDefaults:[];
  const hasUpgradeCatalog=Array.isArray(initial.upgradeDefaults);
  const defaultById=new Map(upgradeDefaults.map(d=>[d.id,d]));
  let upgradeMoves=cloneMoves(initial.upgradeMoves).filter(m=>defaultById.has(m.id));
  let savedMoves=cloneMoves(upgradeMoves);
  let selectedUpgradeId=null,upgradeGhost=null;
  const actionPast=[],actionFuture=[];

  let revision=initial.revision,lastSaved=JSON.stringify(initial.props),busy=false,closed=false,notice='',confirmClose=false,confirmClear=false;
  const cells=[...yard.cells.values()],first=cells.find(c=>c.level<=level);
  let cursor={x:first.x,z:first.z},listKey=null;
  const x0=Math.min(...cells.map(c=>c.x)),z0=Math.min(...cells.map(c=>c.z));
  const width=Math.max(...cells.map(c=>c.x))-x0+1,depth=Math.max(...cells.map(c=>c.z))-z0+1;
  const size=18,map=get('map'),ctx=map.getContext('2d');
  map.width=width*size;map.height=depth*size;
  const opt=(label,value)=>new Option(label,value);
  get('piece').append(opt('Choose a piece',''),...YARD_PIECE_IDS.map(id=>{
    const p=yardPiece(id);
    return opt(p.label+(p.w>1||p.d>1?' ('+p.w+'×'+p.d+')':''),id);
  }));
  const filled=(x,z,w,d,fill,inset=0)=>{
    ctx.fillStyle=fill;ctx.fillRect((x-x0)*size+inset,(z-z0)*size+inset,w*size-inset*2,d*size-inset*2);
  };
  const resolvedUpgrades=()=>upgradeDefaults.map(def=>{
    const m=upgradeMoves.find(v=>v.id===def.id);
    return m?{...def,x:m.x,z:m.z,rotation:m.rotation,moved:m.x!==def.defaultX||m.z!==def.defaultZ||m.rotation!==0}:{...def,x:def.defaultX,z:def.defaultZ,rotation:0,moved:false};
  });
  const occupiedByPlaced=props=>{
    const occ=new Set();
    for(const p of props){
      const [w,d]=yardPieceFootprint(p.kind,p.rotation);
      for(let dx=0;dx<w;dx++)for(let dz=0;dz<d;dz++)occ.add((p.x+dx)+':'+(p.z+dz));
    }
    return occ;
  };
  const occupiedByUpgrades=excludeId=>{
    const occ=new Set();
    for(const u of resolvedUpgrades()){
      if(u.id===excludeId)continue;
      const [w,d]=rotSize(u.w,u.d,u.rotation);
      for(let dx=0;dx<w;dx++)for(let dz=0;dz<d;dz++)occ.add((u.x+dx)+':'+(u.z+dz));
    }
    return occ;
  };
  const isUpgradeGhostValid=g=>{
    if(!g||!Number.isSafeInteger(g.x)||!Number.isSafeInteger(g.z))return false;
    const def=defaultById.get(g.id);if(!def)return false;
    const [rw,rd]=rotSize(def.w,def.d,g.rotation);
    const sameAnchor=g.x===def.defaultX&&g.z===def.defaultZ;
    const placedOcc=occupiedByPlaced(editor.snapshot().draft.placed);
    const upgOcc=occupiedByUpgrades(g.id);
    for(let dx=0;dx<rw;dx++)for(let dz=0;dz<rd;dz++){
      const k=(g.x+dx)+':'+(g.z+dz);
      if(!sameAnchor){const cell=yard.cells.get(k);if(!cell||cell.level>level)return false;}
      if(placedOcc.has(k)||upgOcc.has(k))return false;
    }
    return true;
  };
  const isPlacedGhostOverUpgrade=g=>{
    if(!g||!Number.isSafeInteger(g.x)||!Number.isSafeInteger(g.z))return false;
    const [rw,rd]=yardPieceFootprint(g.kind,g.rotation);
    const upgOcc=occupiedByUpgrades(null);
    for(let dx=0;dx<rw;dx++)for(let dz=0;dz<rd;dz++){
      if(upgOcc.has((g.x+dx)+':'+(g.z+dz)))return true;
    }
    return false;
  };
  const canonicalizeMoves=list=>list.filter(m=>{
    const def=defaultById.get(m.id);
    return def&&(m.x!==def.defaultX||m.z!==def.defaultZ||m.rotation!==0);
  }).sort((a,b)=>a.id.localeCompare(b.id));
  const recordUpgradeMove=nextMoves=>{
    actionPast.push({kind:'upgrade',moves:cloneMoves(upgradeMoves)});
    if(actionPast.length>40)actionPast.shift();
    actionFuture.length=0;
    upgradeMoves=canonicalizeMoves(nextMoves);
  };
  const recordPlacedAction=()=>{
    actionPast.push({kind:'placed'});
    if(actionPast.length>40)actionPast.shift();
    actionFuture.length=0;
  };

  function paint(){
    const s=editor.snapshot();
    const rawGhost=upgradeGhost?{...upgradeGhost,valid:isUpgradeGhostValid(upgradeGhost)}:s.ghost;
    const g=rawGhost&&!rawGhost.isUpgrade&&rawGhost.valid&&isPlacedGhostOverUpgrade(rawGhost)?{...rawGhost,valid:false}:rawGhost;
    const dirty=lastSaved!==JSON.stringify(s.draft.placed)||!sameMoves(savedMoves,upgradeMoves);
    const upgrades=resolvedUpgrades();
    const selectedUpg=selectedUpgradeId?upgrades.find(u=>u.id===selectedUpgradeId):null;

    ctx.fillStyle='#101715';ctx.fillRect(0,0,map.width,map.height);
    for(const c of cells)filled(c.x,c.z,1,1,c.level>level?'#353432':c.level?'#436347':'#567c52',1);
    for(const u of upgrades){
      const [w,d]=rotSize(u.w,u.d,u.rotation);
      const inBounds=u.x>=x0&&u.z>=z0&&u.x+w<=x0+width&&u.z+d<=z0+depth;
      if(inBounds)filled(u.x,u.z,w,d,selectedUpg?.id===u.id?'#ffe48a':'#d9a63c',2);
    }
    for(const p of s.props){const [w,d]=yardPieceFootprint(p.kind,p.rotation);
      filled(p.x,p.z,w,d,!selectedUpg&&s.selection?.id===p.id?'#f5d08d':'#b98760',2);}
    if(g&&g.x!==null){
      const [w,d]=g.isUpgrade?rotSize(g.w,g.d,g.rotation):yardPieceFootprint(g.kind,g.rotation);
      filled(g.x,g.z,w,d,g.valid?'#8efcbd':'#ff8879',3);
    }
    ctx.strokeStyle='#fbeac3';ctx.lineWidth=2;ctx.strokeRect((cursor.x-x0)*size+1,(cursor.z-z0)*size+1,size-2,size-2);

    const k=s.props.map(p=>p.id+':'+p.kind).join(',')+'|'+upgrades.map(u=>u.id+':'+(u.moved?'M':'D')).join(',');
    if(k!==listKey){
      const opts=[opt('Placed & upgrades',''),...s.props.map((p,i)=>opt((i+1)+'. '+yardPiece(p.kind).label,p.id))];
      for(const u of upgrades)opts.push(opt('★ '+u.label+(u.moved?' (moved)':' (upgrade)'),u.id));
      get('items').replaceChildren(...opts);
      listKey=k;
    }
    get('items').value=selectedUpg?.id??s.selection?.id??'';get('items').disabled=busy||!!g;
    get('piece').value=g&&!g.editing&&!g.isUpgrade?g.kind:'';get('piece').disabled=busy||s.props.length>=SHARED_YARD_LIMIT;
    for(const id of ['west','north','south','east','select','close'])get(id).disabled=busy;
    get('confirm').textContent=g?.editing?'Confirm move':'Place';

    const canUndo=!g&&(actionPast.length>0||s.canUndo);
    const canRedo=!g&&(actionFuture.length>0||s.canRedo);
    const actions={
      move:(!!selectedUpg||!!s.selection)&&!g,
      duplicate:!selectedUpg&&s.canDuplicate&&s.props.length<SHARED_YARD_LIMIT,
      rotate:!!g,
      confirm:!!g?.valid,
      remove:!selectedUpg&&s.canRemove,
      cancel:!!g,
      undo:canUndo,
      redo:canRedo,
      discard:confirmClose,
      save:dirty&&!g,
    };
    for(const [id,allow] of Object.entries(actions))get(id).disabled=busy||!allow;
    get('reset-upgrade').hidden=!(selectedUpg&&selectedUpg.moved&&!g);
    get('reset-upgrade').disabled=busy||!selectedUpg?.moved||!!g;
    get('discard').hidden=!confirmClose;
    get('clear').disabled=busy||!!g||!s.draft.placed.length;
    get('clear').textContent=confirmClear?'Confirm clear':'Clear lot';
    get('info').textContent=s.props.length+' / '+SHARED_YARD_LIMIT+' pieces · Yard level '+level+(upgrades.length?' · '+upgrades.length+' upgrade'+(upgrades.length>1?'s':''):'');
    const selectionHint=selectedUpg
      ?(selectedUpg.label+' (upgrade). Move or rotate it'+(selectedUpg.moved?', or reset to default.':'. Upgrades cannot be deleted.'))
      :s.canDuplicate?(s.props.length<SHARED_YARD_LIMIT?'Item selected. Move, copy, or remove it.':
        'Yard is full. Move or remove this item; remove a piece before copying.'):'Item selected. Move it.';
    get('notice').textContent=notice||(g?(g.x===null?'Tap a square to preview.':g.valid?(g.isUpgrade?'Upgrade fits here. Tap Confirm move.':'This piece fits.'):'This spot is blocked or locked.'):
      (selectedUpg||s.selection)?selectionHint:'Choose a piece, tap an item, or select a ★ upgrade. Saved yards are visible to visitors.');
    onPreview(g,s.props,{showGrid:true,level,upgradeMoves});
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
    recordPlacedAction();selectedUpgradeId=null;confirmClear=false;
    notice='Yard cleared in this draft. Tap Undo ↶ to put everything back, or Save yard to publish.';
    paint();
  };
  function tap(x,z){
    if(busy)return;
    cursor={x,z};
    if(upgradeGhost){upgradeGhost={...upgradeGhost,x,z};redraw();return;}
    const editorGhost=editor.snapshot().ghost;
    if(editorGhost){editor.tap(x,z);selectedUpgradeId=null;redraw();return;}
    const hitUpg=resolvedUpgrades().find(u=>{
      const [w,d]=rotSize(u.w,u.d,u.rotation);
      return x>=u.x&&x<u.x+w&&z>=u.z&&z<u.z+d;
    });
    if(hitUpg){selectedUpgradeId=hitUpg.id;editor.select(null);redraw();return;}
    selectedUpgradeId=null;
    editor.tap(x,z);redraw();
  }
  function step(dx,dz){
    if(busy)return;const x=Math.max(x0,Math.min(x0+width-1,cursor.x+dx)),z=Math.max(z0,Math.min(z0+depth-1,cursor.z+dz));
    if(upgradeGhost||editor.snapshot().ghost)tap(x,z);else{cursor={x,z};redraw();}
  }
  map.onclick=e=>{const r=map.getBoundingClientRect();tap(x0+Math.floor((e.clientX-r.left)/r.width*width),z0+Math.floor((e.clientY-r.top)/r.height*depth));};
  const dirs={west:[-1,0],east:[1,0],north:[0,-1],south:[0,1]};
  for(const [id,delta] of Object.entries(dirs))get(id).onclick=()=>step(...delta);
  get('select').onclick=()=>tap(cursor.x,cursor.z);
  map.onkeydown=e=>{
    const dir={ArrowLeft:'west',ArrowRight:'east',ArrowUp:'north',ArrowDown:'south'}[e.key];
    if(dir||e.key==='Enter'||e.key===' '){e.preventDefault();e.stopPropagation();if(dir)step(...dirs[dir]);else tap(cursor.x,cursor.z);}
  };
  get('piece').onchange=e=>{
    upgradeGhost=null;selectedUpgradeId=null;
    if(e.target.value)editor.choose(e.target.value);else editor.cancel();
    redraw();
  };
  get('items').onchange=e=>{
    const val=e.target.value;
    if(defaultById.has(val)){selectedUpgradeId=val;editor.select(null);}
    else{selectedUpgradeId=null;editor.select(val);}
    redraw();
  };
  get('duplicate').onclick=()=>{
    const s=editor.snapshot();
    if(busy||selectedUpgradeId||s.props.length>=SHARED_YARD_LIMIT||!editor.duplicate())return;
    cursor={x:s.selection.x,z:s.selection.z};
    confirmClose=false;confirmClear=false;notice='Tap a square to preview your copy. Rotate if needed, then Place.';
    paint();
  };
  get('move').onclick=()=>{
    if(busy)return;
    if(selectedUpgradeId){
      const u=resolvedUpgrades().find(v=>v.id===selectedUpgradeId);
      if(!u)return;
      cursor={x:u.x,z:u.z};
      upgradeGhost={id:u.id,itemId:u.itemId,label:u.label,w:u.w,d:u.d,x:u.x,z:u.z,rotation:u.rotation,editing:true,isUpgrade:true};
      redraw();return;
    }
    const p=editor.snapshot().selection;if(p)cursor={x:p.x,z:p.z};
    editor.move();redraw();
  };
  get('rotate').onclick=()=>{
    if(busy)return;
    if(upgradeGhost){upgradeGhost={...upgradeGhost,rotation:(upgradeGhost.rotation+90)%360};redraw();return;}
    editor.rotate();redraw();
  };
  get('confirm').onclick=()=>{
    if(busy)return;
    if(upgradeGhost){
      if(!isUpgradeGhostValid(upgradeGhost))return;
      const next=upgradeMoves.filter(m=>m.id!==upgradeGhost.id);
      next.push({id:upgradeGhost.id,x:upgradeGhost.x,z:upgradeGhost.z,rotation:upgradeGhost.rotation});
      recordUpgradeMove(next);
      selectedUpgradeId=upgradeGhost.id;upgradeGhost=null;
      redraw();return;
    }
    const raw=editor.snapshot().ghost;
    if(raw&&isPlacedGhostOverUpgrade(raw))return;
    if(editor.confirm()){recordPlacedAction();redraw();}
  };
  get('remove').onclick=()=>{
    if(busy||selectedUpgradeId||upgradeGhost)return;
    if(editor.remove()){recordPlacedAction();redraw();}
  };
  get('reset-upgrade').onclick=()=>{
    if(busy||!selectedUpgradeId||upgradeGhost)return;
    const next=upgradeMoves.filter(m=>m.id!==selectedUpgradeId);
    if(!sameMoves(next,upgradeMoves)){recordUpgradeMove(next);notice='Upgrade reset to its default spot. Tap Undo ↶ to restore or Save yard to publish.';paint();}
  };
  get('cancel').onclick=()=>{
    if(busy)return;
    if(upgradeGhost){upgradeGhost=null;redraw();return;}
    editor.cancel();redraw();
  };
  get('undo').onclick=()=>{
    if(busy||upgradeGhost||editor.snapshot().ghost)return;
    if(actionPast.length){
      const entry=actionPast.pop();
      if(entry.kind==='upgrade'){
        actionFuture.push({kind:'upgrade',moves:cloneMoves(upgradeMoves)});
        upgradeMoves=cloneMoves(entry.moves);
      }else if(editor.undo()){
        actionFuture.push({kind:'placed'});
      }
      selectedUpgradeId=null;redraw();return;
    }
    if(editor.undo()){selectedUpgradeId=null;redraw();}
  };
  get('redo').onclick=()=>{
    if(busy||upgradeGhost||editor.snapshot().ghost)return;
    if(actionFuture.length){
      const entry=actionFuture.pop();
      if(entry.kind==='upgrade'){
        actionPast.push({kind:'upgrade',moves:cloneMoves(upgradeMoves)});
        upgradeMoves=cloneMoves(entry.moves);
      }else if(editor.redo()){
        actionPast.push({kind:'placed'});
      }
      selectedUpgradeId=null;redraw();return;
    }
    if(editor.redo()){selectedUpgradeId=null;redraw();}
  };
  const close=()=>{if(closed)return;closed=true;dialog.close();dialog.remove();onClose();};
  const requestClose=()=>{
    if(busy)return;
    confirmClear=false;
    if(lastSaved===JSON.stringify(editor.snapshot().draft.placed)&&sameMoves(savedMoves,upgradeMoves))close();
    else{confirmClose=true;notice='Save your yard or discard the unsaved edits.';paint();}
  };
  get('close').onclick=requestClose;get('discard').onclick=close;
  dialog.oncancel=e=>{e.preventDefault();requestClose();};
  get('save').onclick=async()=>{
    const props=editor.snapshot().draft.placed;
    const payload={version:initial.version,revision,props,...(hasUpgradeCatalog?{upgradeMoves:cloneMoves(upgradeMoves)}:{})};
    confirmClear=false;busy=true;notice='Saving yard…';paint();
    try{const result=await save(payload);
      if(closed)return;
      revision=result.revision;lastSaved=JSON.stringify(result.props);
      if(Array.isArray(result.upgradeMoves)){upgradeMoves=cloneMoves(result.upgradeMoves);savedMoves=cloneMoves(result.upgradeMoves);}
      confirmClose=false;notice='Yard saved. Visitors can see it.';
    }catch(e){if(!closed)notice=e.message||'Could not save. Try again.';}
    finally{busy=false;if(!closed)paint();}
  };
  document.body.append(dialog);dialog.showModal();paint();
  return {close};
}
