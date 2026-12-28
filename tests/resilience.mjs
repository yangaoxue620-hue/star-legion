import assert from 'node:assert/strict';
import {withBrowser,sleep} from './browser-kit.mjs';
import {html,hash,fileURL,offline,controls,log,music,shot} from './acceptance-kit.mjs';
import {playMath} from './math-driver.mjs';

const report={date:new Date().toISOString(),sha256:hash(html),pass:false};
await withBrowser(async({cdp:c})=>{
  const {click,start,select,type,back,value,state}=controls(c,true);
  await c.viewport(360,640,1,true);
  await c.send('Network.emulateNetworkConditions',offline);
  const injection=await c.send('Page.addScriptToEvaluateOnNewDocument',{source:`
    for(const k of ['sessionStorage','localStorage']) Object.defineProperty(window,k,{configurable:true,get(){throw new DOMException('isolated storage test','SecurityError')}});
    Object.defineProperty(window,'crypto',{configurable:true,value:undefined});
  `});
  await c.navigate(fileURL(html));
  assert.match(await value(),/^STAR-[A-HJ-NP-Z2-9]{4}$/);
  const before=await value();
  await click('btn-random-seed');assert.notEqual(await value(),before);
  const seed='STAR-2026';
  await type(seed);await select('junior');await start();
  const original=await c.eval('JSON.stringify(__GAME__.sim.math.questions)');
  const summary=await c.eval(`(()=>{
    const s=__GAME__.sim,drive=${playMath.toString()};
    const misses=Array.from({length:20},(_,i)=>i+1);
    for(let i=0; i<28000 && s.state==='playing';i++){
      const t=s.boss?.telegraph;
      s.setTargetLane(t?t.lane:drive(s,misses,false));s.step();
    }
    return s.getSummary();
  })()`);
  assert.equal(summary.state,'defeat');assert.equal(summary.math.stars,0);assert.equal(summary.math.correct,0);
  assert.equal(summary.math.answered,summary.math.mistakes.length);
  await state('defeat');await sleep(420);
  await c.eval('document.getElementById("review-title").scrollIntoView({block:"center"})');
  await click('review-title');
  assert.equal(await c.eval('document.querySelectorAll("#review-list li").length'),summary.math.answered);
  await c.eval('document.getElementById("review-list").scrollTop=5000');
  await shot(c,'resilience-review');
  await c.eval('document.getElementById("btn-replay-same").scrollIntoView({block:"center"})');
  await sleep(120);await click('btn-replay-same');await state('playing');
  assert.equal(await c.eval('JSON.stringify(__GAME__.sim.math.questions)'),original);
  await back();assert.notEqual(await value(),seed);
  await click('best-record-box',410);
  const note=await c.eval('document.getElementById("record-note").textContent');
  assert.match(note,/只在当前页面保留/);
  assert.match(await c.eval('document.getElementById("record-junior").textContent'),/0\/20/);
  report.storage={blocked:true,cryptoFallback:true,summary,note};
  await c.send('Page.removeScriptToEvaluateOnNewDocument',{identifier:injection.identifier});
  await c.navigate(null,true);
  assert.match(await value(),/^STAR-[A-HJ-NP-Z2-9]{6}$/);
  assert.equal(await c.eval('document.getElementById("record-junior").textContent'),'暂无纪录');
  await c.eval(`localStorage.setItem("star_legion_grade_v51","bad-json");localStorage.setItem("star_legion_math_v51_college","{bad");localStorage.setItem("star_legion_preferences_v4","{}")`);
  await c.navigate(null,true);
  await select('college');await start();assert.equal(await c.eval('__GAME__.sim.math.grade'),'college');
  report.malformedJSON='recovered';
  const audio=await music(c,'run');
  await sleep(550);
  const sourceId=c.wsUrl.split('/').at(-1);
  const other=await c.send('Target.createTarget',{url:'about:blank',background:false});
  try {
    await c.send('Target.activateTarget',{targetId:other.targetId});
    await c.waitFor('document.hidden===true',6000);
    const stopped=await music(c,null);
    assert.equal(stopped.hidden,true);
    await c.send('Target.activateTarget',{targetId:sourceId});
    await c.waitFor('!document.hidden');
    await state('paused');
    await music(c,null);
    await sleep(390);
    await click('btn-resume');
    await state('countdown');
    await state('playing');
    const resumed=await music(c,'run');
    assert.ok(resumed.position>=.35);
    report.visibility={audio,stopped,resumed};
  } finally {await c.send('Target.closeTarget',{targetId:other.targetId});}
  assert.ok(c.requests.every(r=>r.url.startsWith('file:')));
  report.errors=c.errors;
},{serve:false});
report.pass=true;log('resilience',report);console.log('PASS',report.storage.summary.math.answered,'wrong answers, defeat, replay, storage blocked, malformed JSON, background/resume');
