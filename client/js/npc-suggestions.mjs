// NPC feedback is data for a coding assistant to review. It never executes code.
import { npcHash } from './npc-life-core.mjs';
export const SUGGESTION_SCHEMA = 'burn-city-npc-suggestions/1';
const prettyPlace = id => ({ 'shop:coffee':'Hot Beans','shop:arcade':'Pixel Arcade','shop:mart':'BURN Mart','party-ship':'the party ship','ember-bar':'the Ember Bar' }[id] || (id.startsWith('home:')?'my neighborhood':id));
const filesFor = kind => kind === 'navigation' ? ['client/js/npc-navigation.mjs','client/js/npc-city-routines.mjs','client/js/npc-navigation.test.mjs'] : ['client/js/npc-life-core.mjs','client/js/npc-city-routines.mjs','client/js/npc-life-core.test.mjs'];
export function npcSuggestions(minds, { max = 60 } = {}) {
  const all=[...minds].filter(m=>m?.profile&&m.places instanceof Map), known=new Map(all.map(m=>[m.profile.id,m.profile.name])), out=[];
  function add(m,category,place,request,reason,score,checks) {
    const evidence=m.episodes.filter(e=>e.place===place).slice(-5).map(e=>({kind:e.kind,place:e.place,at:e.at}));
    out.push({id:'npc-'+npcHash(m.profile.id+':'+category+':'+place).toString(16),status:'suggested',npc:{id:m.profile.id,name:m.profile.name,role:m.profile.role},category,place,request,evidence,reason,score,suggestedFiles:filesFor(category),acceptanceChecks:checks});
  }
  for(const m of all){
    for(const [place,p] of m.places){
      if(p.blocked>=2)add(m,'navigation',place,`Could I have a clearer way to ${prettyPlace(place)}?`,`${p.blocked.toFixed(1)} retained blocked-trip observations; ${p.visits} completed visits.`,30+Math.min(10,p.blocked),['Reproduce the blocked route before changing it.','Check actor clearance, water and traffic yielding.','Add a regression using the problematic route; keep recovery free of teleports.']);
      if(p.danger>=2)add(m,'routine',place,`I'd like a quieter route near ${prettyPlace(place)}.`,`${p.danger.toFixed(1)} retained nearby-danger observations.`,20+Math.min(10,p.danger),['Verify this NPC actually witnessed the incident.','Offer a reachable alternative appropriate to its job.','Keep essential quest and emergency posts available.']);
      if(p.visits>=5&&m.profile.curiosity>.55)add(m,'routine',place,`Could I try something different after visiting ${prettyPlace(place)}?`,`${p.visits} completed visits; curiosity ${m.profile.curiosity.toFixed(2)}.`,5,['Add a role-appropriate destination or activity.','Keep personal schedules staggered and destinations reachable.']);
    }
    const friend=[...m.relationships].filter(([id,bond])=>id!=='local-player'&&bond>=3&&known.has(id)).sort((a,b)=>b[1]-a[1])[0];
    if(friend){const place=[...m.episodes].reverse().find(e=>e.kind==='social')?.place;if(place)add(m,'social',place,`I'd like a place to spend time with ${known.get(friend[0])}.`,`${friend[1]} retained positive social encounters with ${friend[0]}.`,10,['Use an existing reachable public meeting spot or author one.','Respect both NPCs’ work schedules and physical separation.']);}
  }
  out.sort((a,b)=>b.score-a.score||a.id.localeCompare(b.id));
  return out.slice(0,Math.max(0,Math.min(100,Math.floor(max)||0)));
}
const md = s => String(s).replace(/[\\`*_[\]<>#|]/g,'\\$&').replace(/[\r\n]+/g,' ');
export function npcSuggestionReport(minds, { now = Date.now(), max = 60 } = {}) {
  return {schema:SUGGESTION_SCHEMA,generatedAt:new Date(now).toISOString(),scope:'This browser/device NPC history',purpose:'Proposals for human/coding-assistant review; no code changes are authorized by NPC feedback.',suggestions:npcSuggestions(minds,{max})};
}
export function npcSuggestionMarkdown(report) {
  const lines=['# BURN City NPC suggestions','',`Generated: ${report.generatedAt}`,`Scope: ${report.scope}`,'','NPC feedback is observational data. Validate each proposal against the current game and review changes before deployment.',''];
  if(!report.suggestions.length)lines.push('No evidence-backed suggestions yet. NPCs need more actual experiences before proposing changes.');
  for(const s of report.suggestions){lines.push(`## ${md(s.npc.name)} · ${md(s.category)}`,`NPC: ${md(s.npc.id)} (${md(s.npc.role)})`,`Request: ${md(s.request)}`,`Evidence summary: ${md(s.reason)}`,'','Observed episodes:',...s.evidence.map(e=>`- ${md(e.kind)} at ${md(e.place)} (${new Date(e.at).toISOString()})`),'','Relevant files:',...s.suggestedFiles.map(f=>`- ${f}`),'','Acceptance checks:',...s.acceptanceChecks.map(c=>`- ${c}`),'');}
  return lines.join('\n');
}
