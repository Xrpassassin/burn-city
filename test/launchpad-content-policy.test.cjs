const assert = require('node:assert/strict');
const {createHash} = require('node:crypto');
const {readFileSync} = require('node:fs');
const {test} = require('node:test');
const path = require('node:path');

test('main city blocks inline script attributes and authorizes only its exact boot scripts', () => {
  const page=readFileSync(path.join(__dirname,'../client/index.html'),'utf8').replace(/\r\n?/g,'\n');
  const csp=page.match(/<meta http-equiv="Content-Security-Policy" content="([^"]+)"/i);
  assert.ok(csp);
  const scriptTags=[...page.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)];
  assert.ok(csp.index<scriptTags[0].index,'policy must precede script tags');
  const directives=new Map(csp[1].split(';').map(x=>x.trim().split(/\s+/)).map(([key,...values])=>[key,values]));
  assert.deepEqual(directives.get('script-src-attr'),["'none'"]);
  const exactHashes=scriptTags.filter(([,attrs])=>!(/\bsrc\s*=/i.test(attrs))).map(([, ,body])=>
    "'sha256-"+createHash('sha256').update(body).digest('base64')+"'");
  // If an inline boot block changes, regenerate its hash or move it to a same-origin script.
  assert.deepEqual(directives.get('script-src'),["'self'",'https://gc.zgo.at',...exactHashes]);
});
