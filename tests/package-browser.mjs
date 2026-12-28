// 解压后验收。每次启动一个新配置的真实 Chrome，网络断开，按路径打开用户入口。
import {withBrowser,sleep} from './browser-kit.mjs';
import {controls,hash,offline,fileURL,music,version,shot,log} from './acceptance-kit.mjs';
import {playMath} from './math-driver.mjs';
import assert from 'node:assert/strict';
import path from 'node:path';
import fs from 'node:fs';
const entries=process.argv.slice(2);
assert.equal(entries.length,5,'轻量单 HTML、完整包 index、最小重建 HTML、静态 index、独立 HTML');
const names=['light','full-index','rebuild','static','html'];
const grades=['primary','junior','senior','college','classic'];
const report={start:new Date().toISOString(),sha256:hash(entries[0]),results:[],pass:false};
for (const [i,entry] of entries.entries()) {
  const phone=i%2===0,grade=grades[i],label=names[i];
  await withBrowser(async({cdp:c})=>{
    await c.viewport(...(phone?[390,844,1,true]:[1280,720,1,false]));
    await c.send('Network.emulateNetworkConditions',offline);
    await c.navigate(fileURL(entry));
    const info=await c.eval('__GAME__.getVersionInfo()');
    assert.deepEqual(info,version);
    assert.equal(await c.eval('navigator.onLine'),false);
    const href=await c.eval('location.href');
    if (label==='full-index') assert.equal(href,fileURL(path.join(path.dirname(entry),'星途军团-V'+version.js+'.html')));
    else {assert.equal(href,fileURL(entry));assert.equal(hash(entry),report.sha256);}
    const {value,type,click,select,start,back,state}=controls(c,phone);
    const seed=await value();
    await c.navigate(null,true);
    const refreshed=await value();
    assert.notEqual(seed,refreshed);
    await type('zip-demo');await select(grade);const menu=await music(c,'menu');
    await start();
    assert.equal(await c.eval('__GAME__.sim.seed'),'ZIP-DEMO');
    assert.equal(await c.eval('__GAME__.sim.math.grade'),grade);
    const run=await music(c,'run');
    await shot(c,'package-'+label);
    const advance=stop=>c.eval(`(()=>{
      const drive=${playMath.toString()},s=__GAME__.sim;
      for (let k=0;k<20000 && s.state==='playing'&&(!${stop}||!s.boss?.active);k++) {
        s.setTargetLane(drive(s));s.step();
      }
      return s.getSummary();
    })()`);
    await advance(true);const boss=await music(c,'boss');
    const summary=await advance(false);
    await state('victory');await sleep(670);
    assert.equal(summary.math.correct,20);assert.equal(summary.math.stars,3);
    assert.equal(summary.math.points,1820);assert.equal(summary.math.armyGain,468);
    assert.equal(summary.bossesDefeated,1);
    await click('btn-replay-same');await state('playing');
    assert.equal(await c.eval('__GAME__.sim.seed'),'ZIP-DEMO');
    await back();assert.notEqual(await value(),'ZIP-DEMO');
    assert.ok(c.requests.every(x=>x.url.startsWith('file:')));
    report.results.push({label,grade,entry:path.basename(entry),browser:(await c.send('Browser.getVersion')).product,
      seed,refreshed,info,offline:true,requests:c.requests.map(x=>decodeURIComponent(x.url.split('/').pop())),menu,run,boss,summary,errors:c.errors});
    log('package-browser',report);
    console.log(label,grade,seed,refreshed,summary.state,summary.math.correct,'PASS');
  },{serve:false});
}
report.pass=true;log('package-browser',report);
