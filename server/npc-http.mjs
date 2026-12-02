import { timingSafeEqual } from 'node:crypto';
export function createNpcHttp({ world, enabled=()=>true, feedbackToken=()=>'' }={}) {
  function reader(req){const expected=String(feedbackToken()||''),given=String(req.headers?.['x-npc-feedback-token']||'');if(expected.length<24||given.length>256)return false;const a=Buffer.from(expected),b=Buffer.from(given);return a.length===b.length&&timingSafeEqual(a,b);}
  return async function handle(req,res,url,{json,body,who,gate,ip}={}) {
    if(!url.pathname.startsWith('/api/npcs/'))return false;
    const reply=(status,data)=>{json(res,status,data);return true;};
    if(!enabled())return reply(503,{enabled:false,error:'npc_shared_memory_disabled'});
    if(req.method==='GET'&&url.pathname==='/api/npcs/world'){
      const raw=url.searchParams.get('since')||'0';if(!/^\d{1,16}$/.test(raw)||!Number.isSafeInteger(+raw))return reply(400,{error:'invalid_cursor'});
      if(gate?.('npc-read:'+ip,40,60000))return reply(429,{error:'slow_down'});
      return reply(200,world.snapshot(+raw));
    }
    if(req.method==='GET'&&url.pathname==='/api/npcs/suggestions'){
      if(gate?.('npc-ideas:'+ip,8,60000))return reply(429,{error:'slow_down'});return reply(200,world.feedback());
    }
    if(req.method==='GET'&&url.pathname==='/api/npcs/feedback'){
      if(String(feedbackToken()||'').length<24)return reply(503,{error:'npc_feedback_reader_not_configured'});
      if(gate?.('npc-feed-auth:'+ip,12,60000))return reply(429,{error:'slow_down'});
      if(!reader(req))return reply(401,{error:'reader_auth_required'});
      return reply(200,world.feedback());
    }
    if(url.pathname==='/api/npcs/mine'||url.pathname==='/api/npcs/observe'){
      const user=who?.();if(!user?.acct)return reply(401,{error:'sign_in_required'});
      if(req.method==='GET'&&url.pathname==='/api/npcs/mine')return reply(200,{schema:'burn-city-npc-personal/1',npcs:world.personal(user.acct)});
      if(req.method==='POST'&&url.pathname==='/api/npcs/observe'){
        if(gate?.('npc-write:'+user.acct,8,60000)||gate?.('npc-write-ip:'+ip,16,60000))return reply(429,{error:'slow_down'});
        const input=await body();if(!input||Object.keys(input).some(k=>k!=='events')||!Array.isArray(input.events)||input.events.length<1||input.events.length>12)return reply(400,{error:'invalid_observations'});
        const results=input.events.map(e=>world.report(user.acct,e));
        return reply(200,{results,revision:world.revision(),personal:world.personal(user.acct)});
      }
    }
    return reply(405,{error:'method_or_route_not_supported'});
  };
}
