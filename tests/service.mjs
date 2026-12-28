// Start the exact localhost-only serve command documented for a source checkout.
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import {root} from './browser-kit.mjs';
import {APP_VERSION} from '../src/version.js';

export async function withGameService(job) {
  const child=spawn(process.execPath,['tools/serve.mjs'],{cwd:root,windowsHide:true,stdio:['ignore','pipe','pipe']});
  try {
    const origin=await new Promise((resolve,reject)=>{
      const timeout=setTimeout(()=>reject(new Error('Game service did not start')),8000);
      child.once('error',reject);
      child.once('exit',()=>{clearTimeout(timeout);reject(new Error('Game service stopped before listening'));});
      child.stdout.on('data',buf=>{
        const addr=buf.toString().match(/http:\/\/127\.0\.0\.1:(\d+)\//);
        if(addr){clearTimeout(timeout);resolve(addr[0]);}
      });
    });
    const headers={};
    for(const key of ['index.html','src/main.js','css/style.css','assets/team.webp','星途军团-V5.1.1.html']){
      const file=key==='index.html'?'':key;
      const url=origin+file+(key.endsWith('.html')?'':'?v='+APP_VERSION);
      const initial=await fetch(url);
      assert.equal(initial.status,200);
      const bytes=fs.readFileSync(path.join(root,key));
      assert.ok(Buffer.from(await initial.arrayBuffer()).equals(bytes));
      const tag=initial.headers.get('etag');
      assert.ok(tag&&tag.length>20);
      const control=initial.headers.get('cache-control');
      assert.match(control,/no-cache/);
      assert.match(control,/must-revalidate/);
      const matching=await fetch(url,{headers:{'If-None-Match':tag}});
      assert.equal(matching.status,304);
      const stale=await fetch(url,{method:'HEAD',headers:{'If-None-Match':'"out-of-date"','If-Modified-Since':'Mon, 01 Jan 2035 00:00:00 GMT'}});
      assert.equal(stale.status,200);
      assert.equal(+stale.headers.get('Content-Length'),bytes.length);
      headers[key]={bytes:bytes.length,contentType:initial.headers.get('Content-Type'),control,etag:tag,matching:matching.status,stale:stale.status};
    }
    assert.equal((await fetch(origin+'tests/driver.mjs')).status,404);
    assert.equal((await fetch(origin+'README.md')).status,404);
    return await job({origin,headers});
  } finally {
    if(child.exitCode===null&&child.signalCode===null){
      const closed=once(child,'close');child.kill('SIGTERM');await closed;
    }
  }
}
