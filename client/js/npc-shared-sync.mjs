// Transport only: no renderer, timers or storage. Tests can run multiple independent clients.
export function createNpcSharedSync({base,fetcher=fetch,token=()=>'',onMode=()=>{},onWorld=()=>{},onPersonal=()=>{},onReset=()=>{},clock=Date.now}={}) {
  let mode='local',cursor=0,busy=false,auth='',generation=0,personalVersion=0,stopped=false;
  const queue=new Map(),last=new Map();
  const state={mode,cursor:0,queued:0,confirmed:0,pending:0,dropped:0,error:null};
  function setMode(next){if(mode!==next){mode=next;state.mode=next;onMode(next);}}
  function identity(){const next=token()||'';if(next!==auth){auth=next;generation++;queue.clear();last.clear();state.queued=0;state.canObserve=!!next;onPersonal([]);return true;}return false;}
  async function request(path,{body,auth:credential='',signal}={}) {
    const response=await fetcher(base+path,{method:body?'POST':'GET',credentials:'omit',cache:'no-store',redirect:'error',headers:{...(body?{'content-type':'application/json'}:{}),...(credential?{authorization:'Bearer '+credential}:{})},...(body?{body:JSON.stringify(body)}:{}),signal});
    if(!response.ok)throw new Error('npc_http_'+response.status);
    return response.json();
  }
  async function sync(){
    if(busy||stopped)return false;busy=true;identity();const version=generation,credential=auth;
    const abort=new AbortController(),timeout=setTimeout(()=>abort.abort(),8000);
    try{
      for(let page=0;page<8;page++){
        const data=await request('/api/npcs/world?since='+cursor,{signal:abort.signal});
        if(stopped)return false;
        if(data?.schema!=='burn-city-npc-world/1'||data.enabled!==true||!Number.isSafeInteger(data.cursor)||!Number.isSafeInteger(data.revision)||!Array.isArray(data.npcs)||data.npcs.length>128)throw new Error('invalid_npc_world');
        if(data.revision<cursor){cursor=0;onReset();continue;}
        if(Number.isFinite(data.serverTime))state.clockOffset=data.serverTime-clock();
        onWorld(data.npcs);cursor=data.cursor;state.cursor=cursor;setMode('shared');
        if(!data.more)break;
      }
      if(credential&&version===generation&&token()===credential){
        const privateVersion=personalVersion;
        try{const mine=await request('/api/npcs/mine',{auth:credential,signal:abort.signal});
          if(version===generation&&privateVersion===personalVersion&&token()===credential&&Array.isArray(mine.npcs)){state.canObserve=true;onPersonal(mine.npcs);}
        }catch(e){if(e.message!=='npc_http_401')throw e;if(version===generation){state.canObserve=false;queue.clear();state.queued=0;onPersonal([]);}}
      }
      state.error=null;return true;
    }catch(e){if(!stopped){queue.clear();state.queued=0;state.error=e.message;setMode('offline');}return false;}
    finally{clearTimeout(timeout);busy=false;}
  }
  function observe(npc,kind,place,other=null){
    identity();if(mode!=='shared'||!auth||state.canObserve===false||stopped||kind==='help')return false;
    if(!['visit','blocked','danger','social','music','work','greeting'].includes(kind))return false;
    const event={npc,kind,place,...(other&&other!=='local-player'?{other}:{})};
    const key=JSON.stringify(event),now=clock(),cooldown=kind==='blocked'?30000:120000;
    if(last.has(key)&&now-last.get(key)<cooldown)return false;
    if(queue.size>=96){state.dropped++;return false;}last.set(key,now);if(last.size>2048)last.delete(last.keys().next().value);
    queue.set(key,event);state.queued=queue.size;return true;
  }
  async function flush(){
    identity();if(stopped||mode!=='shared'||!auth||!queue.size)return false;
    if(state.sending)return false;state.sending=true;const credential=auth,version=generation;
    const batch=[...queue.entries()].slice(0,12);for(const [key]of batch)queue.delete(key);state.queued=queue.size;
    const abort=new AbortController(),timeout=setTimeout(()=>abort.abort(),8000);
    try{
      const data=await request('/api/npcs/observe',{auth:credential,body:{events:batch.map(([,e])=>e)},signal:abort.signal});
      if(stopped||version!==generation||token()!==credential)return false;
      for(const r of data.results||[]){if(r.status==='confirmed')state.confirmed++;if(r.status==='pending')state.pending++;}
      if(Array.isArray(data.personal)){personalVersion++;onPersonal(data.personal);}return true;
    }catch(e){state.error=e.message;return false;}finally{clearTimeout(timeout);state.sending=false;}
  }
  async function feedback(){const report=await request('/api/npcs/suggestions');if(report?.schema!=='burn-city-npc-suggestions/1')throw new Error('invalid_npc_feedback');return report;}
  return {state,sync,flush,observe,feedback,identity,stop(){stopped=true;generation++;queue.clear();state.queued=0;}};
}
