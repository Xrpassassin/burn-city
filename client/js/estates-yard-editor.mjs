import {composeEstateYardProps} from './estates-yard-props.mjs';
import {yardPiece,yardPieceFootprint} from './estates-yard-assets.mjs';

const clone=s=>({moves:s.moves.map(p=>({...p})),placed:s.placed.map(p=>({...p}))});

// Local editor state only. The host still owns session authorization, reads,
// persistence, and conflict handling. A ghost never modifies the layout.
export function createEstateYardEditor({yard,level,defaults=[],moves=[],placed=[],newId}={}) {
  const compose=s=>composeEstateYardProps({yard,level,defaults,...s});
  let state=clone({moves,placed}),ghost=null,selected=null,serial=0;
  if(!compose(state))throw new TypeError('Invalid starting yard');
  const past=[],future=[];
  const lookup=id=>compose(state).find(p=>p.id===id);
  const allocate=newId??(()=>{let id;do{id='yard-'+(++serial);}while(lookup(id));return id;});
  const commit=next=>{
    if(!compose(next))return false;
    past.push(state);
    if(past.length>32)past.shift();
    state=next;
    future.length=0;
    return true;
  };
  function proposed(){
    if(!ghost||!Number.isSafeInteger(ghost.x)||!Number.isSafeInteger(ghost.z))return null;
    const {editing,...prop}=ghost;
    const next=clone(state);
    if(!editing) {
      next.placed.push(prop);
    } else if(defaults.some(p=>p.id===prop.id)) {
      next.moves=next.moves.filter(p=>p.id!==prop.id);
      next.moves.push({id:prop.id,x:prop.x,z:prop.z,rotation:prop.rotation});
    } else {
      next.placed=next.placed.map(p=>p.id===prop.id?prop:p);
    }
    return next;
  }
  const clear=()=>{ghost=null;selected=null;};
  return {
    choose(kind){
      if(!yardPiece(kind))return false;
      selected=null;
      ghost={id:allocate(),kind,x:null,z:null,rotation:0,editing:false};
      return true;
    },
    tap(x,z) {
      if(!Number.isSafeInteger(x)||!Number.isSafeInteger(z))return;
      if(ghost){ghost={...ghost,x,z};return;}
      selected=compose(state).find(p=>{
        const [w,d]=yardPieceFootprint(p.kind,p.rotation);
        return x>=p.x&&x<p.x+w&&z>=p.z&&z<p.z+d;
      })?.id??null;
    },
    select(id){if(!ghost)selected=lookup(id)?.id??null;},
    move(){
      const p=lookup(selected);
      if(!p||ghost)return false;
      ghost={...p,editing:true};
      return true;
    },
    duplicate(){
      const p=state.placed.find(p=>p.id===selected);
      if(!p||ghost)return false;
      ghost={id:allocate(),kind:p.kind,x:null,z:null,rotation:p.rotation,editing:false};
      return true;
    },
    rotate(){if(ghost)ghost={...ghost,rotation:(ghost.rotation+90)%360};},
    confirm(){
      const next=proposed();
      if(!next||!commit(next))return false;
      selected=ghost.id;
      ghost=null;
      return true;
    },
    remove(){
      if(ghost||!state.placed.some(p=>p.id===selected))return false;
      const next=clone(state);
      next.placed=next.placed.filter(p=>p.id!==selected);
      if(!commit(next))return false;
      clear();
      return true;
    },
    clearPlaced(){
      if(ghost||!state.placed.length)return false;
      const next=clone(state);
      next.placed=[];
      if(!commit(next))return false;
      clear();
      return true;
    },
    cancel(){ghost=null;},
    undo(){
      if(ghost||!past.length)return false;
      future.push(state);state=past.pop();clear();return true;
    },
    redo(){
      if(ghost||!future.length)return false;
      past.push(state);state=future.pop();clear();return true;
    },
    snapshot(){
      const next=proposed();
      return {draft:clone(state),props:compose(state),selection:lookup(selected)??null,
        ghost:ghost?{...ghost,valid:!!next&&!!compose(next)}:null,
        canDuplicate:!ghost&&state.placed.some(p=>p.id===selected),
        canRemove:!ghost&&state.placed.some(p=>p.id===selected),
        canUndo:!ghost&&past.length>0,canRedo:!ghost&&future.length>0};
    }
  };
}
