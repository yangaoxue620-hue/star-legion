// 真 Chrome、临时配置文件。除预置旧存档、无存储环境和固定步长过场外，始终使用玩家的入口。
import assert from 'node:assert/strict';
import {withBrowser,sleep} from './browser-kit.mjs';
import {withGameService} from './service.mjs';
import {html,hash,offline,fileURL,log,shot,controls,version,music} from './acceptance-kit.mjs';
import {COURSES,makeQuestions} from '../src/courseBank.js';
import {chooseLane} from './driver.mjs';
import {playMath} from './math-driver.mjs';

const saved={star_legion_runner_best_v1:{bestScore:9876,peakArmy:3333,bestEndlessDist:4050,wins:8},
  star_legion_math_v5:{bestScore:8100,correct:15,wins:5},
  star_legion_grade_v51:{grade:'__proto__'},
  star_legion_preferences_v4:{quality:'auto',sound:true,music:true,shake:true,motion:false,musicVolume:39},
  star_legion_math_pace_v5:{relaxed:false}};
function advance(stop,missed,driveMath,driveRoute) {
  const s=__GAME__.sim;
  for(let i=0;i<28000&&s.state==='playing';i++) {
    if(stop==='boss' && s.boss?.active) break;
    if(stop==='second' && s.bossesDefeated>=2) break;
    if(stop==='last' && s.distance>=s.math.questions[19].z-31) break;
    if(stop==='idle' && s.math.history.length>=20 && s.state==='playing'){
      const t=s.boss?.telegraph;
      if(t)s.setTargetLane(t.lane);
    } else if(stop!=='idle') s.setTargetLane(s.math?driveMath(s,missed):driveRoute(s));
    s.step();
  }
  return s.getSummary();
}
async function runTest(c,link,phone,kind) {
  const result={entry:kind,started:new Date().toISOString(),browser:(await c.send('Browser.getVersion')).product,
    sha256:hash(html),seeds:[],input:{},audio:{},modes:{},grades:{},pass:false};
  const save=()=>log('browser-'+kind,result);
  const portrait=phone?[390,844,2,true]:[1366,768,1,false];
  const rotated=phone?[844,390,2,true]:[768,1024,1,false];
  const {click,type,select,start,value,state,back}=controls(c,phone);
  const get=id=>`document.getElementById(${JSON.stringify(id)})`;
  const field=(id,key)=>c.eval(get(id)+'.'+key);
  const visible=async id=>{await c.eval(get(id)+'.scrollIntoView({block:"center"})');await sleep(80);};
  const read=key=>c.eval('JSON.parse(localStorage.getItem('+JSON.stringify(key)+'))');
  const mode=()=>c.eval('document.querySelector(".mode-btn.active").dataset.mode');
  const game=()=>c.eval('__GAME__.getSummary()');
  const seed=()=>c.eval('__GAME__.sim.seed');
  const grade=()=>c.eval('__GAME__.sim.math.grade');
  const cards=()=>c.eval('JSON.stringify(__GAME__.sim.math.questions)');
  const enabled=()=>c.eval('__GAME__.renderer.options');
  const jump=async(stop,missed=[])=>{
    const res=await c.eval(`(${advance.toString()})(${JSON.stringify(stop)},${JSON.stringify(missed)},${playMath.toString()},${chooseLane.toString()})`);
    await sleep(155);return res;
  };
  const fresh=async(previous,why)=>{
    const v=await value();
    assert.match(v,/^STAR-[A-HJ-NP-Z2-9]{6}$/);assert.notEqual(v,previous,why);
    result.seeds.push({why,seed:v});return v;
  };
  const menuFromEnd=async()=>{
    const before=await seed();
    await visible('btn-result-menu');await click('btn-result-menu');await state('ready');
    await fresh(before,'result to menu');
  };
  const setChoice=async(id,end)=>{
    await visible(id);
    await c.eval(get(id)+'.focus()');
    const name=end?'End':'Home';
    for (const type of ['keyDown','keyUp']) await c.send('Input.dispatchKeyEvent',{type,code:name,key:name,windowsVirtualKeyCode:end?35:36});
    await sleep(100);
  };
  try{
    await c.viewport(...portrait);
    if(phone)await c.send('Network.emulateNetworkConditions',offline);
    await c.navigate(link);
    assert.deepEqual(await c.eval('__GAME__.getVersionInfo()'),version);
    assert.equal(await c.eval('navigator.onLine'),!phone);
    assert.equal((await c.eval('__GAME__.music.status()')).playing,null);
    const first=await fresh(null,'initial');
    assert.equal(await seed(),first);
    await c.eval('for(const [k,v] of Object.entries('+JSON.stringify(saved)+')) localStorage.setItem(k,JSON.stringify(v));');
    for(let i=1;i<=8;i++){
      await c.navigate(null,true);
      const newSeed=await fresh(result.seeds.at(-1).seed,'ordinary reload '+i);
      assert.equal(newSeed,await seed());assert.equal(await mode(),'normal');
      assert.deepEqual(await c.eval('__GAME__.getVersionInfo()'),version);
      assert.ok(await c.eval('document.getElementById("input-seed").scrollWidth<=document.getElementById("input-seed").clientWidth+1'));
    }
    assert.equal(new Set(result.seeds.map(x=>x.seed)).size,9);
    result.reloadUnique=9;
    await shot(c,kind+'-01-home');
    await click('btn-random-seed');
    const rolled=await fresh(result.seeds.at(-1).seed,'dice');
    await click('btn-settings',430);
    result.audio.menu=await music(c,'menu');
    assert.equal(result.audio.menu.volume,.39);
    await shot(c,kind+'-02-settings');
    await click('toggle-music');await music(c,null);assert.equal(await c.eval('__GAME__.sound.muted'),false);
    await click('toggle-music');await music(c,'menu');
    await click('toggle-sound');await music(c,null);assert.equal(await c.eval('__GAME__.sound.muted'),true);
    await click('toggle-sound');await music(c,'menu');
    await click('music-volume');
    const volume=Number(await field('music-volume','value'));
    assert.ok(volume>=45&&volume<=55);
    assert.equal((await c.eval('__GAME__.music.status()')).volume,volume/100);
    await click('toggle-shake');await click('toggle-motion');
    assert.equal((await enabled()).shake,false);assert.equal((await enabled()).motion,true);
    await setChoice('quality',true);assert.equal((await enabled()).quality,'lite');
    await setChoice('math-pace',true);assert.equal(await field('math-pace','value'),'relaxed');
    await click('btn-close');
    assert.equal(await value(),rolled);
    result.options=await enabled();
    await c.navigate(null,true);await fresh(rolled,'after settings reload');
    assert.deepEqual(await enabled(),result.options);
    assert.equal(await field('math-pace','value'),'relaxed');
    await type('  星火-edu 7 ');
    const raw=await value();
    await click('mode-math',300);
    await shot(c,kind+'-03-choose');
    assert.equal(await mode(),'normal');
    await click('grade-cancel');assert.equal(await mode(),'normal');assert.equal(await value(),raw);
    await click('mode-math',290);
    await c.key('Escape');await sleep(170);
    assert.equal(await field('grade-dialog','open'),false);assert.equal(await value(),raw);
    await click('mode-endless');await click('mode-math',290);await click({x:2,y:2});
    assert.equal(await field('grade-dialog','open'),false);assert.equal(await mode(),'endless');
    await select('primary');assert.equal(await mode(),'math');assert.equal(await value(),raw);
    await click('mode-math',290);await click('grade-cancel');assert.match(await field('btn-start','innerText'),/小学/);
    await click('btn-how',240);assert.equal(await c.eval('document.querySelector(".math-help").hidden'),false);
    await shot(c,kind+'-04-help');await click('btn-close');await start();
    assert.equal(await seed(),'星火-EDU 7');assert.equal(await grade(),'primary');
    const rate=await c.eval('new Promise(resolve=>{const s=__GAME__.sim,t=s.time,p=performance.now();setTimeout(()=>resolve((s.time-t)*1000/(performance.now()-p)),1350)})');
    assert.ok(rate>.28&&rate<.69,'Relaxed clock '+rate);
    result.relaxedPrimaryRate=rate;
    await click('answer-right');await c.waitFor('__GAME__.sim.getActiveLane()===1');
    await click('answer-left');await c.waitFor('__GAME__.sim.getActiveLane()===0');
    await click('btn-lane-right');await c.waitFor('__GAME__.sim.getActiveLane()===1');
    await click({x:22,y:386});await c.waitFor('__GAME__.sim.getActiveLane()===0');
    if (!phone) {
      await c.wheel(-115);await c.waitFor('__GAME__.sim.getActiveLane()===1');
      await c.key('ArrowLeft');await c.waitFor('__GAME__.sim.getActiveLane()===0');
    } else {
      await c.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:80,y:400}]});
      await c.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:300,y:405}]});
      await c.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
      await c.waitFor('__GAME__.sim.getActiveLane()===1');
    }
    result.input=await c.eval('__GAME__.inputStats');
    await click('btn-mute');await music(c,null);await click('btn-mute');await music(c,'run');
    await click('btn-pause',370);await state('paused');await music(c,null);
    const frozen=await game();await c.viewport(...rotated);await sleep(420);assert.deepEqual(await game(),frozen);
    await shot(c,kind+'-05-rotate-pause');
    await click('btn-resume');await state('playing');await music(c,'run');
    await c.viewport(...portrait);await sleep(150);
    await click('btn-restart-top');assert.equal(await seed(),'星火-EDU 7');assert.equal(await grade(),'primary');
    await click('btn-pause',360);await click('btn-restart-pause');await state('playing');assert.equal(await seed(),'星火-EDU 7');
    await back();await fresh('星火-EDU 7','pause to menu');
    await click('btn-settings',200);await setChoice('quality',false);await setChoice('math-pace',false);
    await click('toggle-shake');await click('toggle-motion');await click('btn-close');
    await type('   ');await start();const generated=await seed();
    assert.match(generated,/^STAR-[A-HJ-NP-Z2-9]{6}$/);await back();await fresh(generated,'blank to menu');
    await type('abcdefghijklmnopqrstuvwx1234');await start();assert.equal(await seed(),'ABCDEFGHIJKLMNOPQRSTUVWX');
    await back();await fresh('ABCDEFGHIJKLMNOPQRSTUVWX','long seed to menu');
    save();console.log(kind,'startup, reloads, storage, settings, cancel, input, rotation and seed bounds PASS');

    for(const [id,course] of Object.entries(COURSES)) {
      const manual='EDU-'+id.toUpperCase();
      await type(manual);await select(id);
      assert.equal(await value(),manual);
      await start();assert.equal(await seed(),manual);assert.equal(await grade(),id);
      const original=await cards();
      const questions=JSON.parse(original);
      assert.deepEqual(questions.map(({z,from,...q})=>q),JSON.parse(JSON.stringify(makeQuestions(manual,id))));
      assert.equal(await field('math-seconds','hidden'),id==='classic');
      await shot(c,kind+'-'+id+'-first',170);
      await click('btn-pause',370);await state('paused');await click('btn-restart-pause');
      assert.equal(await cards(),original);
      const missed=[2,6,11,19];
      await jump('last',missed);
      await c.waitFor('document.getElementById("math-index").innerText.startsWith("20/20")');
      assert.ok((await field('math-expression','innerText')).includes(questions[19].text));
      await shot(c,kind+'-'+id+'-last');
      if(id==='college'){
        await click('btn-pause',390);
        const freeze=await game();
        await shot(c,kind+'-college-pause');
        assert.ok((await field('pause-math','innerText')).includes(questions[19].text));
        assert.deepEqual(await game(),freeze);
        await click('btn-resume');await state('playing');
      }
      const summary=await jump('finish',missed);
      await state('victory');await sleep(600);
      assert.equal(summary.math.correct,16);
      assert.equal(summary.math.stars,2);assert.equal(summary.math.answered,20);
      assert.deepEqual(summary.math.mistakes.map(m=>m.number),missed);
      assert.equal(Number(await field('res-score','innerText')),summary.score);
      assert.equal(await field('res-seed','innerText'),manual);
      await visible('review-title');await click('review-title');
      assert.equal(await field('math-review','open'),true);
      for (const m of summary.math.mistakes) {
        const review=await field('review-list','textContent');
        assert.ok(review.includes(m.text)&&review.includes(m.hint)&&review.includes('正解 '+m.answer));
      }
      await visible('math-result');await shot(c,kind+'-'+id+'-review');
      await visible('btn-replay-same');await click('btn-replay-same');await state('playing');
      assert.equal(await cards(),original);assert.equal(await seed(),manual);assert.equal(await grade(),id);
      const perfect=await jump('finish');
      await state('victory');await sleep(640);
      assert.equal(perfect.math.stars,3);
      assert.equal(perfect.math.correct,20);assert.equal(perfect.math.points,1820);
      assert.equal(await field('math-review','hidden'),true);
      const recordKey=id==='classic'?'star_legion_math_v5':'star_legion_math_v51_'+id;
      const current=await read(recordKey);
      assert.deepEqual(current,{bestScore:Math.max(id==='classic'?8100:0,perfect.score,summary.score),correct:20,wins:id==='classic'?7:2});
      assert.deepEqual(await read('star_legion_runner_best_v1'),saved.star_legion_runner_best_v1);
      if(id!=='classic')assert.deepEqual(await read('star_legion_math_v5'),saved.star_legion_math_v5);
      await visible('btn-replay-new');await click('btn-replay-new');await state('playing');
      const random=await fresh(manual,'random replay '+id);
      assert.equal(await seed(),random);assert.notEqual(await cards(),original);assert.equal(await grade(),id);
      if(id==='junior') {
        await jump('finish');
        await state('victory');await sleep(680);await menuFromEnd();
      } else {await back();await fresh(random,'pause return '+id);}
      assert.equal(await mode(),'math');assert.match(await field('btn-start','innerText'),new RegExp(course.label));
      result.grades[id]={manual,summary,perfect,current,random};
      save();console.log(kind,id,'16/20 review, same-seed replay, 20/20, random replay, storage PASS');
    }
    await c.navigate(null,true);
    assert.equal(await mode(),'normal');
    await click('best-record-box',420);
    for(const id of Object.keys(COURSES))assert.match(await field(id==='classic'?'record-math':'record-'+id,'innerText'),/20\/20/);
    await shot(c,kind+'-06-records');await click('btn-close');
    const stored=await read('star_legion_math_v5');
    const beforeAll=await c.eval('JSON.stringify(Object.entries(localStorage).filter(([k])=>k.startsWith("star_legion_math_v51_")).sort())');
    for(const route of ['normal','endless']) {
      await click('mode-'+route);await type('star-2026');await start();
      assert.equal(await seed(),'STAR-2026');assert.equal((await game()).mode,route);
      assert.equal(await c.eval('__GAME__.sim.math'),null);
      assert.equal(await field('math-hud','hidden'),true);
      result.audio.run=await music(c,'run');
      await shot(c,kind+'-'+route+'-play');
      if(route==='normal') {
        await jump('boss');result.audio.boss=await music(c,'boss');
        await shot(c,kind+'-07-boss');
        await click('btn-pause',410);await music(c,null);await click('btn-resume');
        const resumed=await music(c,'boss');
        assert.ok(resumed.position>0);
        result.modes.normal=await jump('finish');
        assert.equal(result.modes.normal.bossesDefeated,1);
        await state('victory');await sleep(710);
        await menuFromEnd();
      } else {
        result.modes.endless=await jump('second');
        assert.equal(result.modes.endless.bossesDefeated,2);
        assert.equal(result.modes.endless.state,'playing');
        await back();await fresh('STAR-2026','endless to menu');
      }
    }
    assert.deepEqual(await read('star_legion_math_v5'),stored);
    assert.equal(await c.eval('JSON.stringify(Object.entries(localStorage).filter(([k])=>k.startsWith("star_legion_math_v51_")).sort())'),beforeAll);
    result.finalStorage=await c.eval('Object.fromEntries(Object.entries(localStorage).filter(([k])=>k.startsWith("star_legion_")).map(([k,v])=>[k,JSON.parse(v)]))');
    result.network=c.requests.map(r=>r.url.split('/').pop());
    if(phone)assert.ok(c.requests.every(x=>x.url.startsWith('file:')));
    else {
      const urls=c.requests.map(r=>new URL(r.url));
      assert.ok(urls.every(u=>u.hostname==='127.0.0.1'));
      for (const url of urls.filter(u=>/\.(js|css|webp|mp3)$/.test(u.pathname))) assert.equal(url.searchParams.get('v'),version.js);
      for (const scene of ['menu','run','boss'])assert.ok(urls.some(u=>u.pathname.endsWith('music-'+scene+'.mp3')));
    }
    result.pass=true;
  } catch(error) {
    result.failure=String(error.stack||error);
    await shot(c,'debug-'+kind,0).catch(()=>{});
    throw error;
  } finally {
    result.browserErrors=c.errors;save();
  }
  console.log(kind,'PASS',result.seeds.length,'seed events,',Object.keys(result.grades).length,'math tracks,',result.modes.normal.state,'and endless',result.modes.endless.bossesDefeated);
}
const target=process.argv[2]||'both';
if(target!=='offline')await withGameService(async({origin,headers})=>{
  log('local-service',headers);
  await withBrowser(({cdp})=>runTest(cdp,origin,false,'http'),{serve:false});
});
if(target!=='http')await withBrowser(({cdp})=>runTest(cdp,fileURL(html),true,'offline'),{serve:false});
