// 真实时钟、普通单文件、浏览器离线。不写仿真，不变速。只看题板和危险提示完成操作。
import {withBrowser,sleep} from './browser-kit.mjs';
import {html,hash,fileURL,log,shot,controls,music,offline,version} from './acceptance-kit.mjs';
import {makeQuestions,getCourse} from '../src/courseBank.js';
import assert from 'node:assert/strict';

const grades=process.argv.slice(2);
const seed='EDU-2026';
for (const grade of grades.length?grades:['primary','junior','senior','college','classic']) {
  getCourse(grade);
  const phone=['primary','senior','classic'].includes(grade);
  const viewport=phone?[390,844,1,true]:[1280,720,1,false];
  const record={date:new Date().toISOString(),grade,seed,sha256:hash(html),viewport,
    policy:'No fast forward. Read only the visible question and warning controls to steer. No writes to simulation, no time overrides.',
    questions:[],warnings:0,audio:{},pass:false};
  const save=()=>log('real-'+grade,record);
  try {
    await withBrowser(async({cdp:c})=>{
      await c.viewport(...viewport);
      await c.send('Network.emulateNetworkConditions',offline);
      await c.navigate(fileURL(html));
      record.browser=(await c.send('Browser.getVersion')).product;
      assert.deepEqual(await c.eval('__GAME__.getVersionInfo()'),version);
      assert.equal(await c.eval('navigator.onLine'),false);
      const {type,select,start,click}=controls(c,phone);
      await type(seed);
      await select(grade);
      record.audio.menu=await music(c,'menu');
      const key=makeQuestions(seed,grade);
      const zero=performance.now();
      await start();
      record.audio.run=await music(c,'run');
      let warning=-1,last=null;
      const time=()=>+((performance.now()-zero)/1000).toFixed(2);
      while (time()<520) {
        const scene=await c.eval(`(()=>{
          const e=id=>document.getElementById(id),m=e('math-hud');
          return {state:document.body.dataset.state,phase:m.hidden?'hidden':m.dataset.phase,
           n:parseInt(e('math-index').innerText),line:e('math-expression').innerText,
           choices:[...m.querySelectorAll('.answer b')].map(b=>Number(b.innerText)),
           warning:Number(e('touch-hint').dataset.warning),boss:!e('hud-boss').classList.contains('hidden')};
        })()`);
        if (scene.state!=='playing') break;
        if (scene.phase==='question' && scene.n!==last?.n) {
          const q=key[record.questions.length];
          assert.equal(scene.n,q.number);
          assert.ok(scene.line.includes(q.text),scene.line+' != '+q.text);
          assert.deepEqual(scene.choices,q.options);
          const lane=scene.choices.indexOf(q.answer);
          last={n:q.number,shown:time(),text:scene.line,choices:scene.choices,answer:q.answer,lane};
          record.questions.push(last);
          await click(lane?'answer-right':'answer-left',90);
          if ([1,10,20].includes(last.n)) {
            last.screenshot=await shot(c,'real-'+grade+'-q'+last.n);
            console.log(grade,last.n,time(),scene.line.replace('\n',' '));
          }
          save();
        } else if (scene.phase==='correct' && last && !last.crossed) {
          last.crossed=time();last.readSeconds=+(last.crossed-last.shown).toFixed(2);
          save();
        } else if (scene.phase==='wrong') throw Error('Unintended miss '+JSON.stringify(scene));
        if (scene.boss && !record.audio.boss) {
          record.audio.boss=await music(c,'boss');
          record.bossStart=time();
        }
        if (scene.warning>=0 && warning!==scene.warning) {
          await click(scene.warning?'btn-lane-left':'btn-lane-right',45);
          record.warnings++;
        }
        warning=scene.warning;
        await sleep(75);
      }
      record.wallSeconds=time();
      record.result=await c.eval('__GAME__.getSummary()');
      record.errors=c.errors;
      record.requests=c.requests.map(({url})=>url.split('/').pop());
      assert.ok(c.requests.every(x=>x.url.startsWith('file:')));
      assert.equal(record.result.state,'victory');
      assert.equal(record.result.math.correct,20);
      assert.equal(record.questions.length,20);
      assert.ok(record.questions.every(q=>q.crossed>q.shown+4));
      assert.equal(record.result.math.points,1820);
      assert.equal(record.result.math.stars,3);
      assert.equal(record.result.seed,seed);
      assert.equal(record.result.math.grade||'classic',grade);
      await shot(c,'real-'+grade+'-win',830);
    },{serve:false});
    record.pass=true;console.log('PASS',grade,record.result.score,record.wallSeconds);
  } finally {save();}
}
