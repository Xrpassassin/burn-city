// Single-owner lease for a client-local world on the live City's existing composer.
// Never add private objects to the public scene or the multiplayer update loop.
export function createPrivateCityLayer({pass, mainScene, mainCamera, depthOfField, blocked=()=>false, clearInput=()=>{}}){
  let current=null;
  function mount({scene,camera,frame}){
    if(current||blocked()||pass.scene!==mainScene||pass.camera!==mainCamera||scene===mainScene||
      !scene?.isScene||!camera?.isCamera||typeof frame!=='function')return null;
    const lease={scene,camera,frame,depth:depthOfField.enabled};
    clearInput();depthOfField.enabled=false;pass.scene=scene;pass.camera=camera;current=lease;
    return ()=>{
      if(current!==lease)return false;
      current=null;
      if(pass.scene===scene&&pass.camera===camera){pass.scene=mainScene;pass.camera=mainCamera;depthOfField.enabled=lease.depth;}
      clearInput();return true;
    };
  }
  function tick(dt,t){
    if(!current)return false;
    current.frame(dt,t);return true;
  }
  return Object.freeze({mount,tick,get active(){return !!current;}});
}
