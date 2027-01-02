import test from 'node:test';
import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';
registerHooks({resolve(specifier,context,next){if(specifier==='three')return {url:new URL('../../client/vendor/three/build/three.module.min.js',import.meta.url).href,shortCircuit:true};return next(specifier,context);}});
globalThis.document={createElement:()=>({getContext:()=>({createRadialGradient:()=>({addColorStop(){}}),fillRect(){}})})};
const {BURNED_KNIGHT_ID,DROP_KING_ID,KALUNGA_ID,FIREKEEPER_WOLF_ID,FIREKEEPER_AVATARS,isBurnedKnightReceipt,isFirekeeperAvatarReceipt,firekeeperAvatarForReceipt,firekeeperSelfProof,buildFirekeeperLook,firekeeperPresentationEnabled,firekeeperInspectionReady}=await import('../../client/js/firekeeper-player-look.mjs');
const {disposeNftChar}=await import('../../client/js/nftchar.js');
const exact={id:BURNED_KNIGHT_ID,key:'fk',name:'The Burned Knight'};
const dropKing={id:DROP_KING_ID,key:'fk',name:'Drop King, Sovereign of Supply'};
const kalunga={id:KALUNGA_ID,key:'fk',name:'Kalunga, The Inferno Warden'};
const wolf={id:FIREKEEPER_WOLF_ID,key:'fk',name:'The Wolf'};
test('ordinary XRPL URL promotes only presentation; explicit rollback and other rooms remain legacy',()=>{
 for(const [room,flag,want] of [['xrpl',null,true],['xrpl','1',true],['xrpl','0',false],['xrpl','',false],['xrpl','yes',false],['sol',null,false],['sol','1',false],['sui',null,false],['sui','1',false]])assert.equal(firekeeperPresentationEnabled(room,flag),want);
});
test('inspection reuses exact current self-proof and already ready near presentation only',()=>{
 const data={nftId:BURNED_KNIGHT_ID,representation:'burned-knight-verified',defaultAvatar:{ready:true,lod:'near'},firekeeperTick(){}};
 assert.equal(firekeeperInspectionReady(true,{userData:data}),true);
 assert.equal(firekeeperInspectionReady(false,{userData:data}),false);
 for(const patch of [{nftId:exact.id.slice(0,-1)+'0'},{representation:'collection-placeholder'},{defaultAvatar:{ready:false,lod:'near'}},{defaultAvatar:{ready:true,lod:'far'}},{firekeeperTick:undefined}])assert.equal(firekeeperInspectionReady(true,{userData:{...data,...patch}}),false);
});
test('exact identity is collection AND token, not metadata name or arbitrary issuer sibling',()=>{
 assert.equal(isBurnedKnightReceipt(exact),true);
 for(const n of [null,{...exact,key:'589'},{...exact,id:exact.id.toLowerCase()},{...exact,id:exact.id.slice(0,-1)+'0'},{name:exact.name,key:'fk'}])assert.equal(isBurnedKnightReceipt(n),false);
 assert.equal(Object.keys(FIREKEEPER_AVATARS).length,4);
 for(const r of [exact,dropKing,kalunga,wolf]){
  assert.equal(isFirekeeperAvatarReceipt(r),true);
  assert.equal(firekeeperAvatarForReceipt(r).id,r.id);
  assert.equal(isFirekeeperAvatarReceipt({...r,key:'589'}),false);
  assert.equal(isFirekeeperAvatarReceipt({...r,id:r.id.toLowerCase()}),false);
 }
});
test('ordinary and unverified exact NFT retain existing placeholder, no special loader or default avatar gate change',()=>{
 for(const [n,opts] of [[exact,{firekeeperVerified:false}],[dropKing,{firekeeperVerified:false}],[kalunga,{firekeeperVerified:false}],[wolf,{firekeeperVerified:false}],[{...exact,id:exact.id.slice(0,-1)+'0'},{firekeeperVerified:true}],[{...exact,key:'589'},{firekeeperVerified:true}]]){
  const root=buildFirekeeperLook(n,opts);assert.equal(root.userData.representation,'collection-placeholder');assert.equal(root.getObjectByName('firekeeper-burned-knight-mount'),undefined);assert.equal(root.userData.firekeeperTick,undefined);disposeNftChar(root);
 }
});
test('receipt belongs to the current authenticated socket and selected token, fails closed on every stale/missing field or cross-token mismatch',()=>{
 const proof={preview:true,authenticated:true,connected:true,selfId:5,welcomeId:5,token:'synthetic-bearer',socketToken:'synthetic-bearer',picker:exact,receipt:exact};
 assert.equal(firekeeperSelfProof(proof),true);
 assert.equal(firekeeperSelfProof({...proof,picker:dropKing,receipt:dropKing}),true);
 assert.equal(firekeeperSelfProof({...proof,picker:kalunga,receipt:kalunga}),true);
 assert.equal(firekeeperSelfProof({...proof,picker:wolf,receipt:wolf}),true);
 // Cross-token mismatch must fail closed: Drop King owner cannot unlock Kalunga or Burned Knight
 assert.equal(firekeeperSelfProof({...proof,picker:dropKing,receipt:kalunga}),false);
 assert.equal(firekeeperSelfProof({...proof,picker:kalunga,receipt:exact}),false);
 for(const patch of [{preview:false},{authenticated:false},{connected:false},{selfId:0},{welcomeId:4},{token:''},{socketToken:'different'},{receipt:null},{picker:null},{receipt:{...exact,key:'589'}}])assert.equal(firekeeperSelfProof({...proof,...patch}),false);
});
