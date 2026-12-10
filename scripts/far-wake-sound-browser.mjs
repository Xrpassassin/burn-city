import assert from 'node:assert/strict';
import { chromium } from 'playwright';

const origin = new URL(process.argv[2] || 'http://127.0.0.1:8093/').origin;
const browser = await chromium.launch({args:['--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader']});
try {
  const ctx = await browser.newContext({viewport:{width:1000,height:650},serviceWorkers:'block'});
  await ctx.route('**/*',r=>{
    const u=new URL(r.request().url());
    if(u.origin!==origin)return r.abort();
    if(u.pathname.startsWith('/api/'))return r.fulfill({status:404,json:{}});
    return r.continue();
  });
  await ctx.addInitScript(() => {
    localStorage.setItem('bc_sound','1');
    const created = [], API = window.AudioContext || window.webkitAudioContext;
    const real = API.prototype.createOscillator;
    API.prototype.createOscillator = function () {
      const node = real.call(this), start = node.start.bind(node), stop = node.stop.bind(node);
      const row = { hz:null, wave:null, stops:0 };
      node.start = (...a)=>{row.hz=node.frequency.value;row.wave=node.type;created.push(row);return start(...a);};
      node.stop = (...a)=>{row.stops++;return stop(...a);};
      return node;
    };
    window.__soundProbe = created;
  });
  const page = await ctx.newPage();
  await page.goto(origin+'/?noguide=1&noenv=1&skybox=0&q=low&live=0&noaegis=1&synccompile=1&spacetest=1&spacemmo=0&gof=0&fleet=0',{waitUntil:'domcontentloaded'});
  await page.waitForFunction(()=>window.__ready&&window.__citySpace?.ready&&document.querySelector('#loader.done'),null,{timeout:150000});
  for(const sel of ['#bcMoveGamesOpen','#bcMgGamesTab','[data-game=space-rpg]']) await page.locator(sel).click();
  const deadline = {timeout:130000,polling:300};
  await page.waitForFunction(()=>window.__citySpace.roam?.toSpace(),null,deadline);
  await page.waitForFunction(()=>window.__citySpace.war?.stats().flying&&window.__soundProbe.some(o=>o.hz===52&&o.wave==='sine'),null,deadline);
  await page.keyboard.down('f');
  try { await page.waitForFunction(()=>window.__citySpace.war?.stats().shots>0&&window.__soundProbe.some(o=>o.hz===700&&o.wave==='triangle'),null,deadline); }
  finally { await page.keyboard.up('f'); }
  assert.equal(await page.evaluate(()=>window.__soundProbe.filter(o=>o.hz===52).length),1);
  await page.evaluate(()=>document.querySelector('#audio').click());
  await page.waitForFunction(()=>window.__soundProbe.some(o=>o.hz===52&&o.stops===1),null,deadline);
  assert.equal(await page.evaluate(()=>window.__city.soundOn()),false);
  console.log('Games → Space RPG: actual thrust and pulse fire start Web Audio; city mute releases the thruster.');
} finally { await browser.close(); }
