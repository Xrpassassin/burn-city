// Original normalized pointer gesture. No copied layout, code or assets.
// Pull down, then drive through the starting line. Release commits once.
const clamp=(n,a,b)=>Math.min(b,Math.max(a,n));
const valid=p=>p&&[p.x,p.y,p.t].every(Number.isFinite);
export function createSwingGesture({putter=false}={}){
  let start=null,back=null,last=null,peak=null,end=null,committed=false;
  const threshold=putter?.06:.14,forward=putter?.055:.12;
  function begin(p){if(!valid(p)||start)return false;start={...p};back=start;last=start;return true;}
  function feed(p){
    if(!start||!valid(p)||p.t<last.t||committed)return false;
    p={...p};
    if(!peak&&p.y>back.y)back=p;
    if(!peak&&back.y-start.y>=threshold&&p.y<back.y-.035)peak=back;
    if(peak&&(!end||p.y<end.y))end=p;
    last=p;return true;
  }
  function finish(p){
    if(!start||committed)return null;
    if(!feed(p)){reset();return null;}
    if(!peak||!end||end.y>start.y-forward||last.y>start.y-forward){reset();return null;}
    const depth=clamp(peak.y-start.y,threshold,.55);
    const stroke=clamp(peak.y-end.y,forward,1);
    const speed=stroke/Math.max(.055,(end.t-peak.t)/1000);
    if(!Number.isFinite(speed)||speed<.20){reset();return null;}
    // Depth and forward velocity both matter. A short deliberate putt has its own range.
    const scale=putter?.40:.55;
    const power=clamp(Math.round(100*(.42*Math.min(1,depth/scale)+.58*Math.min(1,speed/(putter?2.0:3.4)))),1,100);
    const side=(end.x-start.x),path=(peak.x-start.x);
    const direction=clamp(side*30,-20,20);
    // Opposite-sided takeaway and delivery create a draw or fade; straight travel is neutral.
    const shape=putter?0:clamp((side-path)*1.7,-1,1);
    committed=true;return {power,direction,shape};
  }
  function reset(){start=back=last=peak=end=null;committed=false;}
  function status(){return {active:!!start,loaded:!!start&&back.y-start.y>=threshold,depth:start?clamp((back.y-start.y)/.55,0,1):0};}
  return {begin,feed,finish,reset,status};
}
