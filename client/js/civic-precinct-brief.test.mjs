import assert from 'node:assert/strict';
import {test} from 'node:test';
import {makeCivicBrief, paintCivicPrecinctSubline, civicBriefRow, CIVIC_BRIEF_TTL,CIVIC_SIGN_DEFAULT} from './civic-precinct-brief.mjs';
const packet=(lastSeq,condition,extra={})=>({version:1,lastSeq,revision:lastSeq,updatedAt:0,districts:[{id:'civic-plaza',strain:condition==='calm'?0:35,condition,...extra}]});

test('no city snapshot = unknown; incident and recovery are explicit bounded game-only states',()=>{
  const changes=[]; const brief=makeCivicBrief({onVisualChange:v=>changes.push(v.line)});
  assert.equal(brief.read(0).known,false);
  assert.equal(brief.ingest('xrpl',packet(1,'calm'),100),true);
  assert.equal(brief.read(100).line,'PLAZA · CALM');
  assert.equal(brief.ingest('xrpl',packet(2,'stirred'),101),true);
  assert.equal(brief.read(101).line,'PLAZA · UNEASY');
  assert.equal(brief.ingest('xrpl',packet(3,'busy'),102),true);
  assert.equal(brief.read(102).line,'PLAZA · TENSE');
  assert.deepEqual(changes,['PLAZA · CALM','PLAZA · UNEASY','PLAZA · TENSE']);
});

test('scope excludes other worlds, token districts and prototype/free-text states',()=>{
  for(const row of [packet(1,'calm',{id:'BURN'}), packet(1,'calm',{strain:-1}),
    packet(1,'__proto__'),packet(1,'constructor'),packet(1,'<img src=bad>'),
    packet(-1,'stirred'),packet(Infinity,'stirred'),packet('1','stirred'),null,
    {version:1,lastSeq:1,revision:1,updatedAt:0,districts:[{id:'civic-plaza',condition:'calm',strain:101}]},
    {version:1,lastSeq:1,revision:1,updatedAt:0,districts:[...packet(1,'calm').districts,...packet(1,'busy').districts]}])
      assert.equal(civicBriefRow('xrpl',row),null);
  assert.equal(civicBriefRow('solana',packet(1,'calm')),null);
  const brief=makeCivicBrief(); assert.equal(brief.ingest('xrpl',packet(1,'stirred',{id:'BURN'}),100),false);
  assert.equal(brief.read(100).known,false);
});

test('unchanged heartbeats do not repaint; bad or reordered revisions cannot renew stale status',()=>{
  const painted=[]; const brief=makeCivicBrief({onVisualChange:v=>painted.push(v.line)});
  brief.ingest('xrpl',packet(10,'stirred'),100);
  brief.ingest('xrpl',packet(10,'stirred'),200);
  assert.equal(brief.ingest('xrpl',packet(10,'calm'),300),false);
  assert.equal(brief.ingest('xrpl',packet(9,'stirred'),400),false);
  assert.equal(brief.ingest('xrpl',packet(11,'bogus'),500),false);
  assert.equal(brief.read(200+CIVIC_BRIEF_TTL-1).known,true);
  assert.deepEqual(painted,['PLAZA · UNEASY']);
  assert.equal(brief.read(200+CIVIC_BRIEF_TTL).known,false);
  assert.equal(brief.ingest('xrpl',packet(9,'stirred'),200+CIVIC_BRIEF_TTL+1),false);
  assert.equal(brief.read(200+CIVIC_BRIEF_TTL+1).known,false);
  assert.deepEqual(painted,['PLAZA · UNEASY','PLAZA · STATUS UNAVAILABLE']);
});

test('recovery can advance revision without accepting a new external event',()=>{
  const brief=makeCivicBrief();
  assert.equal(brief.ingest('xrpl',packet(4,'stirred'),100),true);
  const recovering={...packet(4,'calm'),revision:5,updatedAt:8};
  assert.equal(brief.ingest('xrpl',recovering,101),true);
  assert.equal(brief.read(101).line,'PLAZA · CALM');
  assert.equal(brief.ingest('xrpl',recovering,1000),true);
  assert.equal(brief.read(1000).known,true);
});

test('disconnect clears the state, new room generation can start fresh, clocks cannot regress',()=>{
  const brief=makeCivicBrief();
  assert.equal(brief.ingest('xrpl',packet(50,'stirred'),100),true);
  assert.equal(brief.read(200).known,true);
  assert.equal(brief.ingest('xrpl',packet(51,'calm'),150),false);
  assert.equal(brief.read(100).line,'PLAZA · UNEASY');
  brief.clear(); assert.equal(brief.read(0).known,false);
  assert.equal(brief.ingest('xrpl',packet(1,'busy'),1),true);
  assert.equal(brief.read(1).line,'PLAZA · TENSE');
});

test('only canonical server projection text and cached opaque subline bytes are painted',()=>{
  const calls=[],stamps=[];
  // Test the bounded real paint path without pretending Node's stand-in is a
  // native glyph renderer. The native browser test verifies exact real pixels.
  const ownerDocument={createElement(tag){
    assert.equal(tag,'canvas');
    const canvas={width:0,height:0,getContext(kind,flags){
      assert.equal(kind,'2d');
      assert.deepEqual(flags,{alpha:false,willReadFrequently:true});
      let ink=0;
      return {
        fillRect(...a){calls.push(['rect',...a]);assert.equal(this.fillStyle,'#0a1020');},
        fillText(...a){calls.push(['text',...a]);ink=a[0].length;},
        getImageData(x,y,w,h){
          assert.deepEqual([x,y,w,h],[0,0,488,35]);
          assert.deepEqual([canvas.width,canvas.height],[w,h]);
          const data=new Uint8ClampedArray(w*h*4);
          for(let i=0;i<data.length;i+=4){data[i]=ink;data[i+3]=255;}
          return {width:w,height:h,data};
        },
      };
    }};
    return canvas;
  }};
  const ctx={canvas:{ownerDocument},putImageData(pixels,x,y){
    assert.deepEqual([x,y,pixels.width,pixels.height],[524,1511,488,35]);
    stamps.push(pixels);
  }};
  const brief=makeCivicBrief(),view=brief.read(0);
  assert.equal(paintCivicPrecinctSubline(ctx,{...view,line:'fake'},{x:512,y:1428}),false);
  assert.equal(paintCivicPrecinctSubline(ctx,view,{x:512,y:1428}),true);
  assert.deepEqual(calls,[['rect',0,0,488,35],['text','PLAZA · STATUS UNAVAILABLE',244,19,478]]);
  calls.length=0;
  assert.equal(brief.ingest('xrpl',packet(1,'calm'),1),true);
  assert.equal(paintCivicPrecinctSubline(ctx,brief.read(1)),true);
  const original=stamps.at(-1);
  assert.deepEqual(calls,[['rect',0,0,488,35],['text','PLAZA · CALM',244,19,478]]);
  calls.length=0;
  assert.equal(brief.ingest('xrpl',packet(2,'stirred',{line:'fake token price'}),100),true);
  assert.equal(paintCivicPrecinctSubline(ctx,brief.read(100)),true);
  assert.deepEqual(calls,[['rect',0,0,488,35],['text','PLAZA · UNEASY',244,19,478]]);
  assert.notDeepEqual(stamps.at(-1).data,original.data);
  assert.equal(paintCivicPrecinctSubline(ctx,brief.read(100),{x:-1,y:1428}),false);
  calls.length=0;
  assert.equal(brief.ingest('xrpl',{...packet(2,'calm'),revision:3},101),true);
  assert.equal(paintCivicPrecinctSubline(ctx,brief.read(101)),true);
  assert.equal(stamps.at(-1),original,'same exact original opaque ImageData, not new glyph rasterization');
  assert.deepEqual(calls,[],'recovery replays cached pixels without repainting glyphs');
  assert.equal(paintCivicPrecinctSubline(ctx,CIVIC_SIGN_DEFAULT),true);
  assert.deepEqual(calls,[['rect',0,0,488,35],['text','PRECINCT 1',244,19.4]]);
});
