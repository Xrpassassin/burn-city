'use strict';

// Size is a JSON-byte budget, not an exact V8 heap measurement. It prevents a few
// large entries from defeating the entry count. Callers keep their own freshness.
function readCache(maxEntries, maxBytes) {
 const entries=new Map();let used=0;
 return {
  get(key){const e=entries.get(key);if(!e)return undefined;entries.delete(key);entries.set(key,e);return e.value;},
  has(key){return entries.has(key);},
  set(key,value){
   const bytes=Buffer.byteLength(JSON.stringify(value))+Buffer.byteLength(key);
   if(bytes>maxBytes)return; // don't evict the last cacheable value
   const old=entries.get(key);if(old){used-=old.bytes;entries.delete(key);}
   entries.set(key,{value,bytes});used+=bytes;
   while(entries.size>maxEntries||used>maxBytes){
    const [k,e]=entries.entries().next().value;entries.delete(k);used-=e.bytes;
   }
  },
 };
}

// Join the same load but don't queue arbitrary new keys. Rejections release a slot.
function readJobs(maxActive) {
 const active=new Map();
 return (key,load)=>{
  if(active.has(key))return active.get(key);
  if(active.size>=maxActive)return Promise.reject(new Error('read_busy'));
  const work=Promise.resolve().then(load).finally(()=>active.delete(key));
  active.set(key,work);return work;
 };
}

async function readBody(response,maxBytes){
 if(!response.body)throw Error('read_empty');
 const reader=response.body.getReader(),chunks=[];let size=0;
 try {
  for(;;){
   const {value,done}=await reader.read();if(done)break;
   size+=value.byteLength;if(size>maxBytes)throw Error('read_size');
   chunks.push(Buffer.from(value));
  }
 } finally { void reader.cancel().catch(()=>{}); }
 return Buffer.concat(chunks,size);
}
module.exports={readCache,readJobs,readBody};
