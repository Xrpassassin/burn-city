import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {registerHooks} from 'node:module';
import * as THREE from '../vendor/three/build/three.module.min.js';
import {createEstateKitCache,ESTATE_KIT_BUILD,estateKitUrl} from './estates-kit-models.mjs';
import {YARD_PIECE_IDS,fitYardPiece,yardPiece,yardPieceFootprint,yardPiecePose} from './estates-yard-assets.mjs';

const threeUrl=new URL('../vendor/three/build/three.module.min.js',import.meta.url).href;
registerHooks({resolve(specifier,context,next){
  return next(specifier==='three'?threeUrl:specifier,context);
}});
const {GLTFLoader}=await import('../vendor/three/examples/jsm/loaders/GLTFLoader.js');

test('local Kenney meshes load through the kit cache and fit their reserved cells at every rotation',async()=>{
  // Meshes use the game's real loader. Stub only the browser's bitmap decoder,
  // after verifying that the bytes it receives are from an actual PNG.
  globalThis.self=globalThis;
  globalThis.ProgressEvent??=class extends Event{constructor(type,init){super(type);Object.assign(this,init);}};
  globalThis.createImageBitmap=async blob=>{
    const bytes=new Uint8Array(await blob.arrayBuffer());
    assert.deepEqual([...bytes.slice(0,8)],[137,80,78,71,13,10,26,10]);
    return {width:1,height:1,close(){}};
  };
  const atlasUrl=new URL('Textures/colormap.png',estateKitUrl(ESTATE_KIT_BUILD[0]));
  const atlas=await readFile(atlasUrl);
  const manager=new THREE.LoadingManager();
  manager.setURLModifier(url=>url===atlasUrl.href?'data:image/png;base64,'+atlas.toString('base64'):url);
  const loader=new GLTFLoader(manager);
  const cache=createEstateKitCache(THREE,{loader:{async loadAsync(url){
    const file=await readFile(new URL(url));
    return loader.parseAsync(file.buffer.slice(file.byteOffset,file.byteOffset+file.byteLength),new URL('.',url).href);
  }}});
  try {
    const assetIds=YARD_PIECE_IDS.map(id=>yardPiece(id).asset).filter(Boolean);
    const assets=await cache.load(assetIds);
    assert.equal(assets.size,new Set(assetIds).size);
    let bytes=atlas.length;
    for(const asset of ESTATE_KIT_BUILD)bytes+=(await readFile(new URL(estateKitUrl(asset)))).length;
    assert.ok(bytes<85000,'new meshes and atlas stay below the mobile budget');
    for(const id of YARD_PIECE_IDS) {
      const spec=yardPiece(id);
      if(!spec.asset)continue;
      const {bbox,parts}=assets.get(spec.asset);
      assert.ok(Math.abs(bbox.min[1])<1e-5,id+' sits on the ground');
      assert.ok(Math.abs(bbox.center[0])<1e-5&&Math.abs(bbox.center[2])<1e-5);
      assert.ok(parts.length>0);
      if(ESTATE_KIT_BUILD.includes(spec.asset))assert.ok(parts.some(part=>part.material?.map),id+' has a loaded atlas');
      const scale=fitYardPiece(id,bbox);
      const [w,h,d]=bbox.size.map((n,i)=>n*scale[i]);
      assert.ok(h<=spec.h+1e-5);
      if(spec.shape==='modular') {
        assert.ok(Math.abs(w-spec.w)<1e-5&&Math.abs(h-spec.h)<1e-5&&Math.abs(d-spec.d)<1e-5);
      }
      for(const rotation of [0,90,180,270]) {
        const [fw,fd]=yardPieceFootprint(id,rotation);
        const {x,z}=yardPiecePose({kind:id,x:-4,z:2,rotation},{x:35,z:-20});
        const [rw,rd]=rotation%180===0?[w,d]:[d,w];
        assert.ok(x-rw/2>=31-1e-5&&x+rw/2<=31+fw+1e-5,id);
        assert.ok(z-rd/2>=-18-1e-5&&z+rd/2<=-18+fd+1e-5,id);
      }
    }
  } finally {cache.dispose();}
});

test('invalid sizes, rotation, unknown assets and fractional anchors are rejected',()=>{
  assert.equal(yardPiece('constructor'),null);
  assert.equal(yardPieceFootprint('brick',45),null);
  assert.equal(fitYardPiece('block',{size:[1,0,1]}),null);
  assert.equal(yardPiecePose({kind:'crate',x:.2,z:0,rotation:0},{x:0,z:0}),null);
  assert.deepEqual(yardPieceFootprint('fence',90),[1,2]);
});
