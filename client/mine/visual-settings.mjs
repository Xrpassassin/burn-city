// Presentation-only defaults. No gameplay, storage, wallet or travel policy.
const flags=Object.freeze(['stone','pickaxe','hubfit']);
const params=search=>search instanceof URLSearchParams?search:new URLSearchParams(search);
export function mineVisualSettings(search){
 const q=params(search);return Object.fromEntries(flags.map(key=>[key,q.get(key)!=='0']));
}
// Carry only explicit recognized visual choices into the existing mine route.
// Ordinary links stay unmodified; no generic query forwarding or permissions.
export function copyMineVisualFlags(search,target){
 const q=params(search);for(const key of flags){const v=q.get(key);if(v==='0'||v==='1')target.set(key,v);}
}
