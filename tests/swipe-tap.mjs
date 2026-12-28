// Chrome 触屏合成事件回归。覆盖快速横滑后的短按、拖出、取消和暂停返回。
import {withBrowser,sleep} from './browser-kit.mjs';
import {html,hash,offline,fileURL,controls,log} from './acceptance-kit.mjs';
import assert from 'node:assert/strict';

const report={sha256:hash(html),date:new Date().toISOString(),taps:[],drags:[],pass:false};
await withBrowser(async({cdp:c})=>{
  await c.viewport(390,844,2,true);await c.send('Network.emulateNetworkConditions',offline);
  await c.navigate(fileURL(html));
  report.browser=(await c.send('Browser.getVersion')).product;
  const {select,start,click,state}=controls(c,true);
  await select('primary');await start();
  await c.eval(`window.events=[];for(const type of ['pointerdown','touchstart','touchend','pointerup','click','touchcancel'])addEventListener(type,e=>events.push([type,e.target.id,Math.round(performance.now())]),true)`);
  const touch=(type,...points)=>c.send('Input.dispatchTouchEvent',{type,touchPoints:points});
  const muted=()=>c.eval('__GAME__.sound.muted');
  const swipe=async()=>{
    await touch('touchStart',{x:80,y:400});await touch('touchMove',{x:300,y:404});await touch('touchEnd');
  };
  for(const gap of [0,10,90,200,320,500,0,50]){
    await c.eval('events.length=0');
    const initial=await muted();
    await swipe();
    if(gap)await sleep(gap);
    await click('btn-mute',190);
    const record={gap,events:await c.eval('events'),muted:await muted()};
    report.taps.push(record);
    assert.equal(record.muted,!initial);
    assert.equal(record.events.filter(([t,id])=>t==='click'&&id==='btn-mute').length,1);
  }
  for(const id of ['btn-mute','btn-pause','btn-restart-top']){
    const p=await c.center(id);
    for(const action of ['out','return','cancel']){
      await c.eval('events.length=0');
      const time=await c.eval('__GAME__.sim.time');
      await touch('touchStart',p);
      if(action==='cancel')await touch('touchCancel');
      else{
        await touch('touchMove',{x:p.x,y:p.y+80});
        if(action==='return')await touch('touchMove',p);
        await touch('touchEnd');
      }
      await sleep(190);
      const events=await c.eval('events');
      report.drags.push({id,action,events});
      assert.equal(events.filter(([t,target])=>t==='click'&&target===id).length,0);
      assert.equal(await muted(),false);await state('playing');
      assert.ok((await c.eval('__GAME__.sim.time'))>=time);
    }
  }
  await swipe();await click('btn-pause',410);await state('paused');
  await click('btn-resume');await state('playing');
  await swipe();await click('btn-restart-top',210);
  assert.ok((await c.eval('__GAME__.sim.time'))<1);
  report.errors=c.errors;
},{serve:false});
report.pass=true;log('swipe-tap',report);
console.log('PASS',report.taps.length,'single taps and',report.drags.length,'drag-out / cancel checks after swipes');
