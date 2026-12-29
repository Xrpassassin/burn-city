import assert from 'node:assert/strict';
import {npcProfile,createNpcMind,learnNpc} from './npc-life-core.mjs';
import {npcSuggestions,npcSuggestionReport,npcSuggestionMarkdown,SUGGESTION_SCHEMA} from './npc-suggestions.mjs';
const m=createNpcMind(npcProfile('maya',{name:'Maya'})),friend=createNpcMind(npcProfile('skye',{name:'Skye'}));
assert.deepEqual(npcSuggestions([m,friend]),[],'no invented suggestions before experience');
const now=Date.now();
learnNpc(m,'blocked','shop:coffee',now);learnNpc(m,'blocked','shop:coffee',now+31000);
let items=npcSuggestions([m,friend]);assert.equal(items.length,1);assert.equal(items[0].category,'navigation');assert.match(items[0].request,/clearer way to Hot Beans/);assert.equal(items[0].evidence.length,2);
const stable=items[0].id;assert.equal(npcSuggestions([m])[0].id,stable,'stable request IDs');
for(let i=0;i<3;i++)learnNpc(m,'social','shop:arcade',now+i*130000,'skye');
items=npcSuggestions([m,friend]);assert.ok(items.some(i=>i.category==='social'&&i.request.includes('Skye')));
assert.equal(npcSuggestions([m,friend],{max:1}).length,1);
const report=npcSuggestionReport([m,friend],{now});assert.equal(report.schema,SUGGESTION_SCHEMA);assert.match(npcSuggestionMarkdown(report),/Relevant files:/);assert.ok(report.suggestions.every(s=>s.status==='suggested'));
assert.match(npcSuggestionMarkdown(npcSuggestionReport([])),/No evidence-backed suggestions/);
assert.ok(!JSON.stringify(report).includes('local-player'),'export excludes player relationship identity');
console.log('NPC suggestions: actual evidence, stable IDs, portable coding reports, bounded queue passed');

// The citizen desk renders only the supplied report; text cannot become
// markup, and rendering never alters the exact export payload. No browser DOM
// dependency is needed for this low-cost unit guard (native layout is tested
// separately via scripts/npc-ideas-ui-browser.mjs).
const {renderNpcSuggestionCards}=await import('./npc-suggestions-ui.mjs');
class TextNode {
  constructor(tag){this.tag=tag;this.children=[];this.attrs={};this._text='';}
  set textContent(s){this._text=String(s);this.children=[];}
  get textContent(){return this._text+this.children.map(c=>c.textContent).join('');}
  append(...nodes){this.children.push(...nodes);}
  replaceChildren(...nodes){this._text='';this.children=nodes;}
  setAttribute(k,v){this.attrs[k]=v;}
  set innerHTML(_){assert.fail('NPC report data must not enter HTML');}
  all(tag){return [...(this.tag===tag?[this]:[]),...this.children.flatMap(c=>c.all(tag))];}
}
globalThis.document={createElement:t=>new TextNode(t)};
try{
 const container=new TextNode('div'),original=JSON.stringify(report);
 renderNpcSuggestionCards(container,report.suggestions);
 assert.equal(container.all('article').length,report.suggestions.length);
 assert.equal(JSON.stringify(report),original,'card rendering leaves exact report export intact');
 const observed=container.all('article')[0];
 assert.ok(observed.textContent.includes(report.suggestions[0].npc.name));
 assert.ok(observed.textContent.includes(report.suggestions[0].request));
 assert.ok(observed.textContent.includes(report.suggestions[0].reason));
 assert.ok(observed.textContent.includes(report.suggestions[0].evidence.length+' records'));
 assert.equal(observed.all('details').length,1);
 const literal='<img src=x onerror=alert(1)>';
 renderNpcSuggestionCards(container,[{npc:{name:literal,id:'test',role:'resident'},category:'test',request:literal,reason:literal,evidence:[],suggestedFiles:[literal],acceptanceChecks:[literal]}]);
 assert.ok(container.textContent.includes(literal));
 assert.equal(container.all('img').length,0);
 assert.ok(!container.textContent.includes('0 records'),'no fabricated observation claim');
 renderNpcSuggestionCards(container,[]);
 assert.equal(container.all('article').length,0,'empty render clears prior evidence');
}finally{delete globalThis.document;}
console.log('NPC suggestion cards: evidence-only text, original payload unchanged, no fabricated records, safe replacement passed');
