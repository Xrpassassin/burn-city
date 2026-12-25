// ResizeObserver callbacks run outside the golf render frame. Resizing the
// drawing buffer there clears the visible canvas until a later rAF. Queue the
// newest CSS size, and apply it only immediately before drawing a new frame.
export function createFrameViewport(renderer,camera){
  let pending=null,current=null;
  return {
    queue(width,height){
      if(!Number.isFinite(width)||!Number.isFinite(height))return;
      pending={width:Math.max(1,Math.floor(width)),height:Math.max(1,Math.floor(height))};
    },
    apply(){
      if(!pending)return false;
      const next=pending;pending=null;
      if(current?.width===next.width&&current?.height===next.height)return false;
      renderer.setSize(next.width,next.height,false);
      camera.aspect=Math.max(.35,next.width/next.height);
      camera.updateProjectionMatrix();
      current=next;return true;
    },
    get size(){return current&&{...current}}
  };
}
