import fs from 'node:fs';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {pathToFileURL} from 'node:url';
import {APP_VERSION} from '../src/version.js';
import {root,sleep} from './browser-kit.mjs';
import assert from 'node:assert/strict';

export const qa=path.resolve(process.env.LEGION_QA||path.join(root,'test-artifacts'));
export const html=path.join(root,'星途军团-V'+APP_VERSION+'.html');
export const hash=filename=>createHash('sha256').update(fs.readFileSync(filename)).digest('hex');
export const fileURL=filename=>pathToFileURL(path.resolve(filename)).href;
export const offline={offline:true,latency:0,downloadThroughput:0,uploadThroughput:0};
export const version={html:APP_VERSION,css:APP_VERSION,js:APP_VERSION,matched:true};
export function log(name,record) {
  fs.mkdirSync(path.join(qa,'logs'),{recursive:true});
  fs.writeFileSync(path.join(qa,'logs',name+'.json'),JSON.stringify(record,null,2)+'\n');
}
export async function shot(c,name,wait=280) {
  await sleep(wait);
  const out=path.join(qa,'screenshots');
  fs.mkdirSync(out,{recursive:true});
  const {data}=await c.send('Page.captureScreenshot',{format:'jpeg',quality:91});
  fs.writeFileSync(path.join(out,name+'.jpg'),Buffer.from(data,'base64'));
  return name+'.jpg';
}
export function controls(c,touch=false) {
  const click=async(id,wait=115)=>{await c.click(id,touch);await sleep(wait);};
  const value=()=>c.eval('document.getElementById("input-seed").value');
  const state=label=>c.waitFor('document.body.dataset.state==='+JSON.stringify(label));
  const select=async grade=>{
    await click('mode-math',265);
    assert.equal(await c.eval('document.getElementById("grade-dialog").open'),true);
    await click('grade-'+grade,130);
    assert.equal(await c.eval('document.getElementById("grade-dialog").open'),false);
    assert.equal(await c.eval('document.getElementById("mode-math").getAttribute("aria-pressed")'),'true');
  };
  const type=async text=>{
    await click('input-seed');
    await c.send('Input.dispatchKeyEvent',{type:'keyDown',code:'KeyA',key:'a',windowsVirtualKeyCode:65,modifiers:2});
    await c.send('Input.dispatchKeyEvent',{type:'keyUp',code:'KeyA',key:'a',windowsVirtualKeyCode:65,modifiers:2});
    if (text) await c.send('Input.insertText',{text});
    else await c.key('Backspace','Backspace');
    await c.key('Enter','Enter');
    await sleep(70);
    assert.equal(await value(),text.slice(0,24));
  };
  const start=async()=>{await click('btn-start');await state('playing');};
  const back=async()=>{await click('btn-pause',375);await state('paused');await click('btn-back-menu');await state('ready');};
  return {click,value,state,select,type,start,back};
}
export async function music(c,scene) {
  await c.waitFor('__GAME__.music.status().playing==='+JSON.stringify(scene),15000);
  const audio=await c.eval(`(()=>{
    const m=__GAME__.music,a=m.active;
    if (!a) return m.status();
    const buf=a.buffer, rms=[];
    for (let j=0;j<buf.numberOfChannels;j++) {
      const arr=buf.getChannelData(j);
      let sum=0;for (let i=0;i<arr.length;i++) sum+=arr[i]*arr[i];
      rms.push(Math.sqrt(sum/arr.length));
    }
    return {...m.status(),loop:a.source.loop,loopEnd:a.source.loopEnd,rms};
  })()`);
  assert.equal(audio.error,null);
  if (scene) {
    assert.equal(audio.loop,true);
    assert.ok(Math.abs(audio.duration-audio.loopEnd)<0.001);
    assert.equal(audio.rms.length,2);
    assert.ok(audio.rms.every(n=>n>0.025 && n<0.85));
    const seconds={menu:35.5556,run:30.9677,boss:40};
    assert.ok(Math.abs(seconds[scene]-audio.duration)<.1);
  }
  return audio;
}
