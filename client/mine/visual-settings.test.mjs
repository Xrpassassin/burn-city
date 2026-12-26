import assert from 'node:assert/strict';
import {mineVisualSettings,copyMineVisualFlags} from './visual-settings.mjs';
const all={stone:true,pickaxe:true,hubfit:true};
assert.deepEqual(mineVisualSettings(''),all);assert.deepEqual(mineVisualSettings('?stone=1&pickaxe=1&hubfit=1'),all);
for(const key of Object.keys(all))assert.deepEqual(mineVisualSettings('?'+key+'=0'),{...all,[key]:false});
assert.deepEqual(mineVisualSettings('?stone=0&pickaxe=0&hubfit=0'),{stone:false,pickaxe:false,hubfit:false});
assert.deepEqual(mineVisualSettings('?stone=evil&pickaxe=&hubfit=unknown'),all);
for(const [q,want] of [['','trip=bind'],['?stone=0&pickaxe=1&hubfit=0&wallet=fake&city=sui&trip=forged','trip=bind&stone=0&pickaxe=1&hubfit=0'],['?stone=evil&pickaxe=unknown&hubfit=','trip=bind']]){
 const target=new URLSearchParams('trip=bind');copyMineVisualFlags(q,target);assert.equal(target.toString(),want);
}
console.log('Mine visual defaults, independent rollback and exact recognized flag forwarding passed.');
