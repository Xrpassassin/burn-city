// Device-local controls for the CB1 and Space War. Never modify city/global keys.
const a=(label,keys,contexts)=>Object.freeze({label,keys:Object.freeze(keys),contexts:Object.freeze(contexts)});
export const SPACE_ACTIONS=Object.freeze({
  up:a('Pitch up',['KeyW','ArrowUp'],['flight','dock']),
  down:a('Pitch down',['KeyS','ArrowDown'],['flight','dock']),
  left:a('Turn left',['KeyA','ArrowLeft'],['flight','dock']),
  right:a('Turn right',['KeyD','ArrowRight'],['flight','dock']),
  rollLeft:a('Roll left',['KeyQ'],['flight']),
  rollRight:a('Roll right',['KeyG'],['flight']),
  interact:a('Nearby action: land, enter or dock',['KeyE'],['flight','dock']),
  boost:a('Boost',['ShiftLeft','ShiftRight'],['flight']),
  brake:a('Brake',['KeyX'],['flight']),
  throttleUp:a('Throttle up',['KeyC'],['flight']),     // Z / X / C = less / stop / more, held together with WASD; mouse wheel too
  throttleDown:a('Throttle down',['KeyZ'],['flight']),
  fire:a('Fire',['KeyF','Space'],['flight']),
  special:a('Special ability',['KeyR'],['flight']),
  target:a('Next target',['KeyT'],['flight']),
  wingFollow:a('Wing: follow me',['Digit1'],['flight']),
  wingAttack:a('Wing: attack target',['Digit2'],['flight']),
  wingHold:a('Wing: hold position',['Digit3'],['flight']),
  wingFree:a('Wing: free fire',['Digit4'],['flight']),
  approach:a('Approach when aligned',['Space'],['dock']),
});
export const FLIGHT_ACTIONS=Object.freeze(['up','down','left','right','rollLeft','rollRight','boost','brake','fire','throttleUp','throttleDown']);
export const SPACE_SETTINGS_KEY='bc.space.controls.v1';
export const SPACE_SETTINGS_EVENT='bc:space-controls-changed';
const ALLOWED=/^(?:Key[A-Z]|Digit[0-9]|Arrow(?:Up|Down|Left|Right)|Shift(?:Left|Right)|Space|Numpad[0-9])$/;
export const legalCode=code=>typeof code==='string'&&ALLOWED.test(code);
const ACTIONS=Object.keys(SPACE_ACTIONS);
const shared=(a,b)=>SPACE_ACTIONS[a].contexts.some(ctx=>SPACE_ACTIONS[b].contexts.includes(ctx));
const same=(a,b)=>a.length===b.length&&a.every((v,i)=>v===b[i]);
export function cleanSpaceSettings(raw){
  const actual=raw&&typeof raw==='object'?raw:{};
  const bindings=Object.fromEntries(ACTIONS.map(k=>{
    const own=actual.bindings?.[k],fallback=SPACE_ACTIONS[k].keys;
    return [k,Array.isArray(own)&&own.length===1&&legalCode(own[0])?Object.freeze([own[0]]):fallback];
  }));
  // Storage can be tampered with or from an older version. Drop invalid
  // overrides, never leave an action silently shadowed or unreachable.
  for(let pass=0;pass<ACTIONS.length;pass++){
    const conflicts=new Set();
    for(const [i,x] of ACTIONS.entries())for(const y of ACTIONS.slice(i+1))
      if(shared(x,y)&&bindings[x].some(code=>bindings[y].includes(code))){
        if(!same(bindings[x],SPACE_ACTIONS[x].keys))conflicts.add(x);
        if(!same(bindings[y],SPACE_ACTIONS[y].keys))conflicts.add(y);
      }
    if(!conflicts.size)break;
    for(const k of conflicts)bindings[k]=SPACE_ACTIONS[k].keys;
  }
  const sensitivity=typeof actual.sensitivity==='number'&&Number.isFinite(actual.sensitivity)?Math.max(50,Math.min(150,Math.round(actual.sensitivity/5)*5)):100;
  return Object.freeze({sensitivity,invert:actual.invert===true,assist:actual.assist!==false,bindings:Object.freeze(bindings)});
}
export const DEFAULT_SPACE_SETTINGS=cleanSpaceSettings(null);
let current=null;
function readStorage(){
  try{return cleanSpaceSettings(JSON.parse(globalThis.localStorage?.getItem(SPACE_SETTINGS_KEY)||'null'));}catch{return DEFAULT_SPACE_SETTINGS;}
}
export const spaceSettings=()=>current||(current=readStorage());
function publish(s){
  current=s;
  try{globalThis.localStorage?.setItem(SPACE_SETTINGS_KEY,JSON.stringify(s));}catch{}
  globalThis.dispatchEvent?.(new Event(SPACE_SETTINGS_EVENT));
  return s;
}
export const resetSpaceSettings=()=>publish(DEFAULT_SPACE_SETTINGS);
export const changeSpaceSettings=controls=>publish(cleanSpaceSettings({...spaceSettings(),...controls}));
export function assignSpaceKey(raw,action,code){
  const s=cleanSpaceSettings(raw);
  if(!Object.hasOwn(SPACE_ACTIONS,action)||!legalCode(code))return {ok:false,error:'reserved_key'};
  const conflict=ACTIONS.find(k=>k!==action&&shared(k,action)&&s.bindings[k].includes(code));
  if(conflict)return {ok:false,error:'key_conflict',conflict};
  return {ok:true,settings:cleanSpaceSettings({...s,bindings:{...s.bindings,[action]:[code]}})};
}
export function bindSpaceKey(action,code){
  const r=assignSpaceKey(spaceSettings(),action,code);
  if(r.ok)publish(r.settings);
  return r;
}
export const matchesSpaceKey=(action,code,s=spaceSettings())=>!!s.bindings[action]?.includes(code);
export const keyName=code=>code==='ShiftLeft'||code==='ShiftRight'?'Shift':/^Arrow/.test(code)?({ArrowUp:'↑',ArrowDown:'↓',ArrowLeft:'←',ArrowRight:'→'}[code]):code.replace(/^Key|^Digit/,'').replace(/^Numpad/,'Num ');
export const keyNames=(action,s=spaceSettings())=>[...new Set(s.bindings[action].map(keyName))].join(' / ');
export function analogSpaceAim(x,y,s=spaceSettings()){
  const k=s.sensitivity/100, clip=n=>Math.max(-1,Math.min(1,n));
  return [clip(x*k)||0,clip(y*k*(s.invert?-1:1))||0];
}
globalThis.addEventListener?.('storage',event=>{
  if(event.key!==null&&event.key!==SPACE_SETTINGS_KEY)return;
  current=readStorage();
  globalThis.dispatchEvent?.(new Event(SPACE_SETTINGS_EVENT));
});
