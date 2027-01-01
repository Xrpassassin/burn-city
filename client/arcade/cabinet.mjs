// Local-only original NES arcade. Nothing runs or loads before a player uses
// the physical cabinet. No audio channel, network scores, or real rewards.
const ROM=new URL('./ember-catcher.nes',import.meta.url);
const VENDOR=new URL('../vendor/jsnes-3.1.0/jsnes.min.js',import.meta.url);
let vendorPromise;
function loadVendor(){
  if(vendorPromise)return vendorPromise;
  vendorPromise=new Promise((resolve,reject)=>{
    const n=document.createElement('script');n.src=VENDOR.href;n.async=true;
    n.onload=()=>{const v=globalThis.jsnes;if(v?.NES&&v?.Controller)resolve(v);else{n.remove();reject(Error('emulator unavailable'));}};
    n.onerror=()=>{n.remove();reject(Error('emulator unavailable'));};
    document.head.append(n);
  }).catch(e=>{vendorPromise=null;throw e;});
  return vendorPromise;
}
function node(tag,text=''){const n=document.createElement(tag);n.textContent=text;return n;}
function button(text){const n=node('button',text);n.type='button';return n;}
function clearCityInput(city){
  for(const k of Object.keys(city.input?.keys||{}))city.input.keys[k]=0;
  for(const k of Object.keys(city.input?.tb||{}))city.input.tb[k]=0;
  if(city.input?.joy){city.input.joy.x=0;city.input.joy.y=0;city.input.joy.id=null;}
}
export function openArcadeCabinet(city){
  if(!city||document.querySelector('dialog[open]'))return false;
  const dlg=node('dialog');dlg.id='bcArcadeCabinet';dlg.setAttribute('aria-labelledby','bcArcadeTitle');
  const style=node('style',`
  #bcArcadeCabinet{position:fixed;inset:0;margin:auto;padding:12px;box-sizing:border-box;border:1px solid #54616a;border-radius:13px;background:#171b21;color:#eef2e7;max-width:min(520px,calc(100vw - 16px));width:100%;max-height:calc(100dvh - 12px);overflow:auto;font-family:system-ui,sans-serif;box-shadow:0 12px 48px #000b}
  #bcArcadeCabinet::backdrop{background:#090c11b8}
  #bcArcadeCabinet header{display:flex;align-items:center;justify-content:space-between;gap:10px}
  #bcArcadeCabinet h2{font-size:17px;color:#ffd291;margin:0;letter-spacing:.04em}
  #bcArcadeCabinet .arcade-body{display:grid;gap:9px;align-items:center;justify-items:center}
  #bcArcadeCabinet .arcade-screen{background:#030507;padding:8px;border:3px solid #36434b;border-radius:12px;box-shadow:inset 0 0 14px #0009;width:min(100%,344px);box-sizing:border-box}
  #bcArcadeCabinet canvas{display:block;image-rendering:pixelated;width:100%;height:auto;aspect-ratio:256/240;max-height:calc(100dvh - 200px);object-fit:contain;background:#070a0d}
  #bcArcadeCabinet .arcade-controls{width:100%;display:grid;grid-template-columns:1fr 1fr;gap:12px}
  #bcArcadeCabinet button{min-height:44px;background:#303d47;color:#fff;border:1px solid #718692;border-radius:8px;padding:5px 12px;font:600 13px system-ui;touch-action:none;user-select:none}
  #bcArcadeCabinet button:active{background:#b35b24}
  #bcArcadeCabinet button:focus-visible{outline:2px solid #ffd291}
  #bcArcadeCabinet .arcade-direction{min-height:48px;font-size:20px}
  #bcArcadeCabinet p{font-size:12px;line-height:1.3;color:#bdc8cd;margin:3px 0}
  @media (max-height:430px) and (orientation:landscape){
   #bcArcadeCabinet{padding:8px;width:min(640px,calc(100vw - 16px));max-width:none}
   #bcArcadeCabinet .arcade-body{grid-template-columns:minmax(0,1fr) minmax(100px,.58fr);gap:8px}
   #bcArcadeCabinet canvas{max-height:calc(100dvh - 106px);max-width:100%;object-fit:contain}
   #bcArcadeCabinet .arcade-controls{grid-template-columns:1fr 1fr;gap:5px}
   #bcArcadeCabinet header{margin-bottom:2px}
  }`);
  const header=node('header'),title=node('h2','PIXEL ARCADE · EMBER CATCHER'),back=button('Back to street');
  title.id='bcArcadeTitle';header.append(title,back);
  const body=node('section');body.className='arcade-body';
  const bezel=node('div');bezel.className='arcade-screen';
  const canvas=node('canvas');canvas.width=256;canvas.height=240;canvas.setAttribute('role','img');canvas.setAttribute('aria-label','Actual NES game screen, Ember Catcher');bezel.append(canvas);
  const panel=node('div'),desc=node('p','Catch the falling embers. Left / right arrows, A / D, or hold the touch buttons. Free local play.'),status=node('p','Loading cartridge…');status.setAttribute('role','status');
  const controls=node('div');controls.className='arcade-controls';
  const directions=[button('◀ Left'),button('Right ▶')];
  directions.forEach(n=>{n.className='arcade-direction';n.disabled=true;controls.append(n);});
  const restart=button('Restart');restart.disabled=true;panel.append(desc,status,controls,restart);body.append(bezel,panel);dlg.append(style,header,body);document.body.append(dlg);
  const context=canvas.getContext('2d',{alpha:false});if(!context){dlg.remove();return false;}
  const pixels=context.createImageData(256,240);
  const abort=new AbortController(),prev=window.__exploreLock,ownLock=()=>dlg.open||!!prev?.();
  let nes=null,rom=null,lib=null,raf=0,last=0,accum=0,closed=false,paused=!document.hasFocus(),started=false,watch=null;
  const held=[new Set(),new Set()],buttons=()=>[lib?.Controller.BUTTON_LEFT,lib?.Controller.BUTTON_RIGHT];
  const apply=(i)=>{if(!nes)return;const k=buttons()[i];if(held[i].size)nes.buttonDown(1,k);else nes.buttonUp(1,k);};
  const release=()=>{for(let i=0;i<2;i++){held[i].clear();apply(i);}};
  const stop=()=>{if(raf)cancelAnimationFrame(raf);raf=0;last=0;accum=0;release();};
  const setStatus=t=>{status.textContent=t;};
  function frame(t){
    raf=0;if(!dlg.isConnected){cleanup();return;}if(closed||!dlg.open||document.hidden||paused||!nes){stop();return;}
    if(!last)last=t-1000/60;
    accum+=Math.min(50,Math.max(0,t-last));last=t;
    // Up to three emulated NTSC frames per display tick; never catch up a hidden tab.
    try{for(let n=0;accum>=1000/60&&n<3;n++,accum-=1000/60)nes.frame();}
    catch{stop();nes=null;setStatus('Cartridge could not run. Return or restart.');return;}
    raf=requestAnimationFrame(frame);
  }
  function resume(){if(!closed&&dlg.open&&!document.hidden&&!paused&&nes&&!raf)raf=requestAnimationFrame(frame);}
  function boot(){
    stop();
    nes=new lib.NES({emulateSound:false,onFrame(data){
      if(closed||!dlg.open)return;
      for(let i=0,j=0;i<data.length&&i<61440;i++,j+=4){const v=data[i];pixels.data[j]=v&255;pixels.data[j+1]=v>>8&255;pixels.data[j+2]=v>>16&255;pixels.data[j+3]=255;}
      context.putImageData(pixels,0,0);
    }});
    nes.loadROM(rom);started=true;directions.forEach(n=>n.disabled=false);restart.disabled=false;setStatus('CATCH THE EMBERS · silent original cartridge');resume();
  }
  function cleanup(){
    if(closed)return;closed=true;watch?.disconnect();abort.abort();stop();nes=null;rom=null;lib=null;
    window.removeEventListener('blur',onBlur);window.removeEventListener('focus',onFocus);
    window.removeEventListener('pagehide',cleanup);document.removeEventListener('visibilitychange',onVisibility);
    clearCityInput(city);if(window.__exploreLock===ownLock)window.__exploreLock=prev;
    dlg.remove();
  }
  function onBlur(){paused=true;stop();if(started)setStatus('Paused · return to resume');}
  function onFocus(){paused=false;if(started&&nes)setStatus('CATCH THE EMBERS · silent original cartridge');resume();}
  function onVisibility(){if(document.hidden)onBlur();else if(document.hasFocus())onFocus();}
  function key(e,down){
    e.stopPropagation();const i=['ArrowLeft','KeyA'].includes(e.code)?0:['ArrowRight','KeyD'].includes(e.code)?1:-1;
    if(i<0)return;
    e.preventDefault();if(down&&!paused&&nes)held[i].add('key:'+e.code);else held[i].delete('key:'+e.code);apply(i);
  }
  dlg.addEventListener('keydown',e=>key(e,true));dlg.addEventListener('keyup',e=>key(e,false));
  dlg.addEventListener('keypress',e=>e.stopPropagation());dlg.addEventListener('cancel',e=>{e.preventDefault();dlg.close();});
  directions.forEach((n,i)=>{
    n.addEventListener('pointerdown',e=>{if(!nes||paused||e.button!==0)return;e.preventDefault();n.setPointerCapture(e.pointerId);held[i].add('pointer:'+e.pointerId);apply(i);});
    for(const name of ['pointerup','pointercancel','lostpointercapture'])n.addEventListener(name,e=>{held[i].delete('pointer:'+e.pointerId);apply(i);});
  });
  back.addEventListener('click',()=>dlg.close());
  restart.addEventListener('click',()=>{if(lib&&rom&&!closed){try{boot();}catch{stop();setStatus('Cartridge unavailable.');}}});
  dlg.addEventListener('close',cleanup,{once:true});
  try{dlg.showModal();}catch{cleanup();return false;}
  window.__exploreLock=ownLock;clearCityInput(city);back.focus();
  watch=new MutationObserver(()=>{if(!dlg.isConnected)cleanup();});watch.observe(document.body,{childList:true});
  window.addEventListener('blur',onBlur);window.addEventListener('focus',onFocus);
  window.addEventListener('pagehide',cleanup,{once:true});document.addEventListener('visibilitychange',onVisibility);
  Promise.all([loadVendor(),fetch(ROM,{signal:abort.signal,credentials:'same-origin'}).then(async r=>{
    if(!r.ok)throw Error('ROM unavailable');const a=new Uint8Array(await r.arrayBuffer());
    if(a.length!==24592||a[0]!==78||a[1]!==69||a[2]!==83||a[3]!==26||a[4]!==1||a[5]!==1)throw Error('invalid cartridge');
    return Array.from(a,v=>String.fromCharCode(v)).join('');
  })]).then(([v,r])=>{if(closed||!dlg.open)return;lib=v;rom=r;boot();}).catch(()=>{if(!closed){stop();setStatus('Cartridge unavailable. Return to street and try again.');}});
  return true;
}
