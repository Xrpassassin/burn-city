import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createServer} from 'node:http';
import {once} from 'node:events';
import {chromium} from 'playwright';
const files={
 '/':'estate-holder-distribution-preview.html',
 '/estate-holder-distribution-preview.css':'estate-holder-distribution-preview.css',
 '/js/estate-holder-distribution-preview.mjs':'js/estate-holder-distribution-preview.mjs',
 '/js/estate-holder-distribution.mjs':'js/estate-holder-distribution.mjs'
};
const methods=[];
const server=createServer(async(req,res)=>{
 methods.push(req.method);
 const file=files[req.url];
 if(req.method!=='GET'||!file){res.writeHead(404).end();return;}
 try{
  const type=file.endsWith('.mjs')?'text/javascript':file.endsWith('.css')?'text/css':'text/html';
  res.writeHead(200,{'Content-Type':type}).end(await readFile(new URL('../client/'+file,import.meta.url)));
 }catch{res.end();}
});
let browser;
try{
 server.listen(0,'127.0.0.1');await once(server,'listening');
 browser=await chromium.launch({args:['--no-sandbox'],executablePath:process.env.CHROMIUM_PATH});
 const page=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
 await page.goto('http://127.0.0.1:'+server.address().port);
 await page.getByLabel('Recipients').selectOption('150');
 await page.getByRole('button',{name:'Review assignments'}).tap();
 assert.match(await page.getByRole('status').textContent(),/150 lots · 150 holders/);
 assert.equal(await page.locator('#assignments li').count(),150);
 await page.getByLabel('Lots per holder').fill('2');
 await page.getByRole('button',{name:'Review assignments'}).tap();
 assert.match(await page.getByRole('status').textContent(),/at most 150/);
 await page.getByLabel('Recipients').selectOption('selected');
 await page.getByRole('checkbox',{name:/^Holder 2 ·/}).check();
 await page.getByRole('checkbox',{name:/^Holder 3 ·/}).check();
 await page.getByRole('button',{name:'Review assignments'}).tap();
 assert.match(await page.getByRole('status').textContent(),/4 lots · 2 holders · 146 lots unassigned/);
 assert.equal(await page.locator('#assignments li').count(),2);
 assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
 assert(methods.every(m=>m==='GET'));
 console.log('Phone: 150 one-each, limit rejection, manual two-each, and no writes passed');
}finally{await browser?.close();await new Promise(resolve=>server.close(resolve));}
