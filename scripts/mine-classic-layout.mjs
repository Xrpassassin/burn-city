// Read the actual classic layout and fail if any expected control disappears.
// The new direct thumbstick is the sole intentionally hidden control.
import assert from 'node:assert/strict';
const EXPECTED=['sell','upgrade','turn-left','forward','turn-right','rise','left','back','right','lower','aim-up','dig','aim-down','surface','city-return','control-mode'];
export async function readClassicLayout(page){return page.evaluate(()=>{
 const view=document.getElementById('view').getBoundingClientRect(),nodes=[...document.querySelectorAll('button,#city-return')];
 const rect=e=>{const r=e.getBoundingClientRect(),runs=[],walker=document.createTreeWalker(e,NodeFilter.SHOW_TEXT);let n;
  while((n=walker.nextNode())){if(!n.textContent.trim())continue;const range=document.createRange();range.selectNodeContents(n);for(const t of range.getClientRects())if(t.width&&t.height)runs.push({x:t.x,y:t.y,w:t.width,h:t.height});}
  const textClip=runs.some(t=>t.x<r.x-1||t.y<r.y-1||t.x+t.w>r.right+1||t.y+t.h>r.bottom+1);
  return {id:e.id,x:r.x,y:r.y,w:r.width,h:r.height,hit:e.disabled||document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)===e,clip:e.scrollWidth>e.clientWidth+1||e.scrollHeight>e.clientHeight+1||textClip,runs,display:getComputedStyle(e).display,rects:e.getClientRects().length};};
 const all=nodes.map(rect);
 return {view:{x:view.x,y:view.y,w:view.width,h:view.height},controls:all.filter(r=>r.id!=='stick'),hidden:all.filter(r=>!r.rects||r.display==='none').map(r=>({id:r.id,w:r.w,h:r.h,display:r.display,rects:r.rects})),scroll:[document.documentElement.scrollWidth,document.documentElement.scrollHeight],mode:window.__mineDebug?.snapshot().controls,toggle:document.getElementById('control-mode')?.getAttribute('aria-pressed')};
 });}
export function assertClassicLayout(info,w,h,label){
 assert.equal(info.mode,'classic',label+' explicit classic route');assert.equal(info.toggle,'true',label+' visible first-person toggle state');
 assert.deepEqual(info.hidden,[{id:'stick',w:0,h:0,display:'none',rects:0}],label+' only direct thumbstick hidden');
 assert.deepEqual(info.controls.map(r=>r.id),EXPECTED,label+' all legacy controls plus mode toggle must exist');
 assert.ok(info.view.w>=150&&info.view.h>=120,label+' actual unobstructed playable view');
 for(const r of info.controls){assert.ok(r.rects>0&&r.display!=='none'&&r.w>=43.9&&r.h>=43.9&&r.x>=-1&&r.y>=-1&&r.x+r.w<=w+1&&r.y+r.h<=h+1&&r.hit&&!r.clip&&r.runs.length>0,label+' control '+JSON.stringify(r));const v=info.view;assert.ok(r.x+r.w<=v.x+.5||r.x>=v.x+v.w-.5||r.y+r.h<=v.y+.5||r.y>=v.y+v.h-.5,label+' control does not overlay world '+r.id);}
 for(let i=0;i<info.controls.length;i++)for(let j=i+1;j<info.controls.length;j++){const a=info.controls[i],b=info.controls[j];assert.ok(a.x+a.w<=b.x+.5||a.x>=b.x+b.w-.5||a.y+a.h<=b.y+.5||a.y>=b.y+b.h-.5,label+' no control overlap: '+a.id+'/'+b.id);}
 assert.ok(info.scroll[0]<=w+1&&info.scroll[1]<=h+1,label+' all controls reachable without scrolling');
}
