// 同源本机服务，加载 V5.0.2 或 V5.1.0，再替换为候选并以 ignoreCache:false 刷新。
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {execFileSync} from 'node:child_process';
import {withBrowser,installGame} from './browser-kit.mjs';
import {html,hash,log,shot,controls,version} from './acceptance-kit.mjs';
import {baseline as original,previous,writeV502} from './v502-fixture.mjs';

const from510=process.argv.includes('--v510');
const baseline=from510?previous:original, oldVersion=from510?'5.1.0':'5.0.2';
const report={start:new Date().toISOString(),sha256:hash(html),oldHash:baseline.htmlHash,entries:[],pass:false};
for (const single of [false,true]) for (const suffix of ['','index.html']){
  const mobile=!!suffix,kind=(single?'single':'modules')+(mobile?'-mobile':'-desktop');
  await withBrowser(async({cdp:c,dir,url,logs})=>{
    console.log('Start',kind);
    const index=path.join(dir,'index.html');
    writeV502(dir,baseline);
    if (single) {
      execFileSync(process.execPath,['tools/build.mjs'],{cwd:dir,windowsHide:true});
      const old=path.join(dir,'星途军团-V'+oldVersion+'.html');
      assert.equal(hash(old),baseline.htmlHash);
      fs.copyFileSync(old,index);
    }
    const past=new Date(Date.now()-120000);fs.utimesSync(index,past,past);
    await c.viewport(...(mobile?[390,844,1,true]:[1280,720,1,false]));
    const link=url+suffix;
    console.log('open old entry',kind);
    await c.navigate(link);
    assert.deepEqual(await c.eval('__GAME__.getVersionInfo()'),{js:oldVersion,html:oldVersion,css:oldVersion,matched:true});
    const {value,click,select,start,back}=controls(c,mobile);
    if(!from510)assert.equal(await value(),'STAR-2026');
    const saved={star_legion_runner_best_v1:{bestScore:6011,wins:2,peakArmy:55,bestEndlessDist:2700},
      star_legion_math_v5:{bestScore:3500,correct:14,wins:3},star_legion_math_pace_v5:{relaxed:true},
      star_legion_preferences_v4:{sound:true,music:true,musicVolume:31,quality:'lite',motion:true,shake:false}};
    await c.eval('for(const [k,v] of Object.entries('+JSON.stringify(saved)+'))localStorage.setItem(k,JSON.stringify(v))');
    if (from510) await select('junior');else await click('mode-math');
    await start();
    assert.equal(await c.eval('__GAME__.sim.math.questions.length'),20);
    await back();
    let count=c.requests.length;
    if(single)fs.copyFileSync(html,index);else installGame(dir);
    // Windows 文件复制可能沿用更早的时间。单用 Last-Modified 的服务会把新内容错判成旧缓存。
    // 先保留这个反例，然后模拟真正写入新入口的发布动作。两个分支都只做普通刷新。
    const copied=fs.statSync(index).mtime;
    const stamp={old:past,copied,preflight:null};
    if (copied<=past) {
      const from=logs.length;
      await c.navigate(null,true);
      stamp.preflight={version:await c.eval('__GAME__.getVersionInfo()'),http:logs.slice(from).join('').split('\n').filter(line=>line.includes(' HTTP/')).slice(0,1)};
      console.log('preserved old timestamp',kind,JSON.stringify(stamp));
      count=c.requests.length;
    }
    const bytes=fs.readFileSync(index);
    fs.writeFileSync(index,bytes);
    stamp.fresh=fs.statSync(index).mtime;
    assert.ok(stamp.fresh>past);
    const before=c.responses.length;
    await c.navigate(null,true);
    const main=c.responses.slice(before).find(r=>r.url===link);
    assert.ok(main&&!main.disk&&main.status===200);
    const raw=await fetch(link);
    assert.equal(raw.status,200);
    assert.ok(Buffer.from(await raw.arrayBuffer()).equals(bytes));
    if(!single) {
      const body=await c.send('Network.getResponseBody',{requestId:main.id});
      assert.ok(Buffer.from(body.body,body.base64Encoded?'base64':'utf8').equals(bytes));
    }
    assert.equal(await c.eval('location.href'),link);
    assert.deepEqual(await c.eval('__GAME__.getVersionInfo()'),version);
    assert.notEqual(await value(),'STAR-2026');
    assert.equal(await c.eval('__GAME__.renderer.options.musicVolume'),31);
    assert.equal(await c.eval('document.getElementById("math-pace").value'),'relaxed');
    if(from510) {
      assert.match(await c.eval('document.getElementById("mode-grade").innerText'),/初中/);
      assert.equal(await c.eval('JSON.parse(localStorage.getItem("star_legion_grade_v51")).grade'),'junior');
    }
    await select('college');await start();
    assert.equal(await c.eval('__GAME__.sim.math.grade'),'college');
    await shot(c,(from510?'cache-510-':'cache-')+kind);
    for (const [k,v] of Object.entries(saved)) assert.deepEqual(await c.eval('JSON.parse(localStorage.getItem("'+k+'"))'),v);
    const requested=c.requests.slice(count).map(x=>new URL(x.url)).filter(u=>/\.(?:js|webp|mp3|css)$/.test(u.pathname));
    if(single)assert.equal(requested.length,0);
    else {
      assert.ok(requested.some(u=>u.pathname.endsWith('/courseBank.js')));
      assert.ok(requested.some(u=>u.pathname.endsWith('/menuSeed.js')));
      assert.ok(requested.every(u=>u.searchParams.get('v')===version.js));
    }
    report.entries.push({kind,stamp,bodyBytes:bytes.length,path:'/'+suffix,old:oldVersion,new:version,ignoreCache:false,oldKeys:Object.keys(saved),requested:requested.map(u=>u.pathname+u.search),errors:c.errors});
    console.log(kind,'PASS',requested.length,'versioned assets');
  });
}
report.pass=true;log(from510?'cache-v510':'cache-upgrade',report);
