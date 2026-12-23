// An artwork can be viewed and browsed without leaving the game.
import {artworkHref,editionHref,galleryOwnerLine} from './pyretheum-gallery.mjs';

export function openGalleryPreview({root, rows, index, gallery, getOwners, button, onClose}) {
  const previousFocus=document.activeElement;
  const node=document.createElement('dialog');
  node.className='burn-tower-panel pyretheum-preview';
  node.setAttribute('aria-labelledby','pyretheum-preview-title');
  Object.assign(node.style,{
    boxSizing:'border-box',width:'min(620px, calc(100vw - 24px))',maxHeight:'calc(100dvh - 24px)',
    overflow:'auto',padding:'clamp(12px, 3vw, 22px)',background:'#151016',color:'#f7efdf',
    border:'1px solid #967345',borderRadius:'16px',boxShadow:'0 24px 75px #000c',
    font:'14px system-ui,sans-serif',pointerEvents:'auto',overscrollBehavior:'contain',
  });
  const style=document.createElement('style');
  style.textContent='.pyretheum-preview::backdrop{background:#08060bd9}.pyretheum-preview :focus-visible{outline:2px solid #f7d798;outline-offset:3px}';
  const el=(tag,value)=>{const n=document.createElement(tag);if(value)n.textContent=value;return n;};
  const header=el('header'), copy=el('div'), eyebrow=el('div',gallery.title.toUpperCase()), title=el('h2');
  title.id='pyretheum-preview-title';
  Object.assign(header.style,{display:'flex',alignItems:'start',justifyContent:'space-between',gap:'10px',marginBottom:'12px'});
  Object.assign(eyebrow.style,{color:'#deb981',fontSize:'11px',letterSpacing:'.12em',fontWeight:'700'});
  Object.assign(title.style,{margin:'4px 0 0',font:'600 clamp(19px, 5vw, 27px) Georgia,serif',overflowWrap:'anywhere'});
  const close=button('CLOSE',true);close.autofocus=true;close.onclick=()=>node.close();
  copy.append(eyebrow,title);header.append(copy,close);
  const stage=el('div'), img=el('img'), missing=el('p','Preview could not load. You can still view this edition on XRP.cafe.');
  Object.assign(stage.style,{position:'relative',display:'grid',placeItems:'center',height:'min(49dvh,430px)',background:'#09080d',borderRadius:'10px',overflow:'hidden',touchAction:'pan-y'});
  Object.assign(img.style,{display:'block',position:'absolute',inset:'0',width:'100%',height:'100%',objectFit:'contain',userSelect:'none'});
  img.draggable=false;missing.hidden=true;missing.style.cssText='margin:0;padding:16px;text-align:center';
  img.addEventListener('load',()=>{img.style.display='block';missing.hidden=true;});
  img.addEventListener('error',()=>{img.style.display='none';missing.hidden=false;});
  stage.append(img,missing);
  const owner=el('p');
  Object.assign(owner.style,{margin:'12px 0',padding:'9px 12px',background:'linear-gradient(110deg,#a77a30 0%,#f8de94 22%,#fff0b6 42%,#d6a84f 49%,#f2d181 70%,#b78939 100%)',border:'1px solid #f2d389',boxShadow:'inset 0 1px 0 #fff2be,inset 0 -2px 0 #835b26,0 2px 8px #0008',borderRadius:'7px',color:'#281709',fontWeight:'700',textShadow:'0 1px #ffe5a480',overflowWrap:'anywhere',fontSize:'12px'});
  const controls=el('div'), nav=el('div'), position=el('span'), prev=button('‹',true), next=button('›',true), market=el('a','VIEW ON XRP.CAFE');
  Object.assign(controls.style,{display:'flex',justifyContent:'space-between',gap:'8px',alignItems:'center',flexWrap:'wrap'});
  Object.assign(nav.style,{display:'flex',alignItems:'center',gap:'10px'});
  Object.assign(position.style,{fontVariantNumeric:'tabular-nums',color:'#deccaf'});
  position.setAttribute('role','status');
  prev.setAttribute('aria-label','Previous artwork');next.setAttribute('aria-label','Next artwork');
  market.target='_blank';market.rel='noopener noreferrer';market.style.cssText=button('',false).style.cssText;
  Object.assign(market.style,{boxSizing:'border-box',display:'inline-flex',alignItems:'center',textDecoration:'none',fontSize:'12px'});
  nav.append(prev,position,next);controls.append(nav,market);
  node.append(style,header,stage,owner,controls);
  let current=index, share=null;
  function refreshOwners(){
    const snap=getOwners();if(share===snap)return;
    share=snap;paintOwner();
  }
  function paintOwner(){
    owner.textContent=(share?galleryOwnerLine(share.owners?.[rows[current].id],true):'Checking XRPL owner…')+(share?.ledger?' · XRPL ledger '+share.ledger:'');
  }
  function show(delta){
    current=(current+delta+rows.length)%rows.length;
    const row=rows[current];title.textContent=row.name;img.alt=row.name;img.src=artworkHref(row.file);
    market.href=editionHref(row.id);position.textContent=(current+1)+' / '+rows.length;paintOwner();
  }
  prev.onclick=()=>show(-1);next.onclick=()=>show(1);
  let start=null;
  stage.addEventListener('pointerdown',e=>{
    if(e.pointerType==='mouse'||!e.isPrimary)return;
    start={id:e.pointerId,x:e.clientX,y:e.clientY};stage.setPointerCapture(e.pointerId);
  });
  stage.addEventListener('pointerup',e=>{
    if(start?.id!==e.pointerId)return;
    const dx=e.clientX-start.x, dy=e.clientY-start.y;start=null;
    if(Math.abs(dx)>=44&&Math.abs(dx)>Math.abs(dy)*1.4)show(dx<0?1:-1);
  });
  stage.addEventListener('pointercancel',()=>{start=null;});
  node.addEventListener('keydown',e=>{
    if(e.code==='KeyE'||/^Digit[1-4]$/.test(e.code))e.stopPropagation();
    if(e.code==='Escape'||e.code==='ArrowLeft'||e.code==='ArrowRight'){
      e.preventDefault();e.stopPropagation();
      if(e.code==='Escape')node.close();else if(!e.repeat)show(e.code==='ArrowLeft'?-1:1);
    }
  });
  node.addEventListener('close',()=>{
    onClose(node);node.remove();
    if(previousFocus?.isConnected)previousFocus.focus({preventScroll:true});
  },{once:true});
  node.refreshGalleryOwners=refreshOwners;
  refreshOwners();show(0);root.append(node);node.showModal();
  return node;
}
