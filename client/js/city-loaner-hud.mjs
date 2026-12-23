// Read-only instruments for the existing loaner/curb-car simulation.
const OBSTACLES='#hud,#rChip,#btns button,#btns a,#status,#minimap,#bcWalletChip,#gearBar button,#bcMenuGear,#joy,#tbtns button,#keysBtn,#prompt,#cityChat,#universe-toggle,#aegisNews,#banner,#recap,#bcNotifyLane .toast,#toasts .toast,#cityToast>*,.bc-wanted-panel,#city-loaner-showroom';
const gap=6;
const intersects=(a,b)=>a.left<b.right+gap&&a.right>b.left-gap&&a.top<b.bottom+gap&&a.bottom>b.top-gap;
export function instrumentHud(hud){
 Object.assign(hud.style,{position:'fixed',zIndex:35,boxSizing:'border-box',width:'202px',padding:'6px 9px',border:'1px solid #83929b',borderRadius:'7px',background:'#111b24f5',color:'#f2e9dd',font:'600 12px system-ui',lineHeight:'1.25',pointerEvents:'none',textAlign:'left',fontVariantNumeric:'tabular-nums'});
 const row=document.createElement('div'),name=document.createElement('span'),speed=document.createElement('strong'),condition=document.createElement('div'),bar=document.createElement('div'),fill=document.createElement('div'),detail=document.createElement('div');
 Object.assign(row.style,{display:'flex',alignItems:'baseline',gap:'6px',justifyContent:'space-between'});
 Object.assign(name.style,{fontSize:'11px',flex:'1'});
 Object.assign(speed.style,{fontSize:'16px',whiteSpace:'nowrap'});
 Object.assign(condition.style,{fontSize:'11px',marginTop:'3px'});
 Object.assign(bar.style,{height:'3px',background:'#35404b',marginTop:'3px',borderRadius:'2px',overflow:'hidden'});
 Object.assign(fill.style,{height:'100%',background:'#8fbeab'});
 Object.assign(detail.style,{fontSize:'10px',color:'#f6c38e',marginTop:'3px'});
 detail.hidden=true;bar.append(fill);row.append(name,speed);
 const safe=document.createElement('div');
 Object.assign(safe.style,{position:'fixed',inset:'max(8px,env(safe-area-inset-top)) max(8px,env(safe-area-inset-right)) max(8px,env(safe-area-inset-bottom)) max(8px,env(safe-area-inset-left))',visibility:'hidden',pointerEvents:'none'});
 document.body.append(safe);
 let last='',lastLayout=-Infinity,position=null,layoutKey='',mode='';
 function mount(next){
  if(mode===next)return;
  mode=next;last='';position=null;lastLayout=-Infinity;
  if(next==='drive')hud.replaceChildren(row,condition,bar,detail);
  else hud.replaceChildren();
 }
 function place(){
  const now=performance.now(),w=window.innerWidth,h=window.innerHeight;
  const menu=window.__bcMenu?.isOpen?.()===true;
  const currentKey=[w,h,mode,detail.hidden,menu].join(':');
  if(now-lastLayout<300&&currentKey===layoutKey)return;
  lastLayout=now;layoutKey=currentKey;
  if(menu){hud.style.visibility='hidden';return;}
  const bounds=safe.getBoundingClientRect();
  const obstacles=[];
  for(const el of document.querySelectorAll(OBSTACLES)){
   if(el===hud||el.hidden||!el.getClientRects().length)continue;
   const s=getComputedStyle(el),r=el.getBoundingClientRect();
   if(s.visibility!=='visible'||s.display==='none'||Number(s.opacity)===0||r.width<1||r.height<1||r.right<=0||r.bottom<=0||r.left>=w||r.top>=h)continue;
   obstacles.push(r);
  }
  // Retain the last legal anchor; when another control appears, find the nearest
  // unoccupied rectangle rather than continuously tracking moving readouts.
  const widths=[Math.min(202,bounds.width),Math.min(170,bounds.width)];
  if(position&&parseFloat(hud.style.width)===widths[1])widths.reverse();
  for(const width of widths){
   hud.style.width=width+'px';
   const height=hud.offsetHeight;
   const valid=({x,y})=>x>=bounds.left&&y>=bounds.top&&x+width<=bounds.right&&y+height<=bounds.bottom&&!obstacles.some(r=>intersects({left:x,right:x+width,top:y,bottom:y+height},r));
   const center=Math.round((w-width)/2);
   const xs=[center,bounds.left,bounds.right-width,...obstacles.flatMap(r=>[Math.floor(r.left-width-gap),Math.ceil(r.right+gap)])];
   const ys=[82,bounds.top,bounds.bottom-height,...obstacles.flatMap(r=>[Math.floor(r.top-height-gap),Math.ceil(r.bottom+gap)])];
   const preferred=position&&valid(position)?position:null;
   const p=preferred??xs.flatMap(x=>ys.map(y=>({x,y}))).filter(valid).sort((a,b)=>Math.abs(a.x-center)+Math.abs(a.y-82)-Math.abs(b.x-center)-Math.abs(b.y-82))[0];
   if(!p)continue;
   position=p;hud.style.left=p.x+'px';hud.style.top=p.y+'px';hud.style.visibility='visible';return;
  }
  // A full menu can consume the viewport. Never paint over its controls.
  hud.style.visibility='hidden';position=null;
 }
 return {
  drive({label,kmh,hp,state,wear,message}){
   mount('drive');hud.hidden=false;
   const key=[label,kmh,hp,state,wear,message].join('|');
   if(last!==key){
    name.textContent=label+' · ';speed.textContent=kmh+' km/h';
    condition.textContent='Condition '+hp+'% · '+state;
    fill.style.width=Math.max(0,Math.min(100,hp))+'%';
    fill.style.background=hp<=35?'#e47876':hp<=72?'#e1ae69':'#8fbeab';
    detail.textContent=wear.replace(/^ · /,'')+(wear&&message?' · ':'')+message;detail.hidden=!detail.textContent;
    last=key;
   }
   place();
  },
  feedback(text){mount('feedback');hud.textContent=text;hud.hidden=false;place();}
 };
}
