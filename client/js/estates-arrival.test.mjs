// Drive the actual arrival scheduler, without a renderer or a network fixture.
import assert from 'node:assert/strict';
import {getEventListeners} from 'node:events';
import {waitForEstateArrival} from './estates-island-live.mjs';

function setup({hidden=false,ready=false,idle=true}={}){
  const host=new EventTarget(),doc=new EventTarget(),controller=new AbortController();
  host.document=doc;doc.hidden=hidden;
  const jobs=new Map();
  function queue(kind){
    return fn=>{const id=Symbol(kind);jobs.set(id,{kind,fn});return id};
  }
  host.requestAnimationFrame=queue('frame');
  if(idle)host.requestIdleCallback=queue('idle');
  host.setTimeout=queue('timer');
  host.cancelAnimationFrame=host.cancelIdleCallback=host.clearTimeout=id=>jobs.delete(id);
  const outcome=waitForEstateArrival(()=>ready,controller.signal,host);
  const expect=kind=>assert.deepEqual([...jobs.values()].map(j=>j.kind),kind?[kind]:[]);
  return {
    outcome,expect,
    reveal(){ready=true},
    visibility(value){doc.hidden=value;doc.dispatchEvent(new Event('visibilitychange'))},
    run(kind){expect(kind);const [id,job]=jobs.entries().next().value;jobs.delete(id);job.fn()},
    stop(reason){if(reason==='pagehide')host.dispatchEvent(new Event(reason));else controller.abort()},
    clean(){
      expect(null);
      for(const [target,event] of [[host,'pagehide'],[doc,'visibilitychange'],[controller.signal,'abort']])
        assert.equal(getEventListeners(target,event).length,0);
    }
  };
}

for(const idle of [true,false]){
  const turn=idle?'idle':'timer',t=setup({hidden:true,idle});
  t.expect(null);t.visibility(false);t.run('frame');t.expect('frame');
  t.visibility(true);t.expect(null);t.reveal();t.visibility(false);t.expect(turn);
  t.visibility(true);t.expect(null);t.visibility(false);t.run(turn);
  assert.equal(await t.outcome,true);
  t.visibility(true);t.visibility(false);t.clean();
}
for(const reason of ['abort','pagehide']){
  for(const options of [{hidden:true},{},{ready:true},{ready:true,idle:false}]){
    const t=setup(options);t.stop(reason);t.visibility(false);
    assert.equal(await t.outcome,false);t.clean();
  }
}
console.log('Estates automatic arrival: hidden suspension, reveal, cancellation and cleanup passed');
