// Node-only mapping used to evaluate the exact browser-pinned Three and IK in CPU tests.
export async function resolve(s,context,next){
 if(s==='three')return {url:new URL('../client/vendor/three/build/three.module.min.js',import.meta.url).href,shortCircuit:true};
 if(s.startsWith('three/addons/'))return {url:new URL('../client/vendor/three/examples/jsm/'+s.slice('three/addons/'.length),import.meta.url).href,shortCircuit:true};
 return next(s,context);
}
