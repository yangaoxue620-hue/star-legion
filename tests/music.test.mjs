import test from 'node:test';
import assert from 'node:assert/strict';
import {MusicEngine} from '../src/music.js';
const flush=()=>new Promise(resolve=>setImmediate(resolve));
function make() {
 const params=()=>({value:1,cancelScheduledValues(){},setValueAtTime(v){this.value=v;},linearRampToValueAtTime(v){this.value=v;},setTargetAtTime(v){this.value=v;}});
 const ctx={state:'running',currentTime:0,destination:{},addEventListener(){},
  createGain(){return {gain:params(),connect(){},disconnect(){}};},
  createBufferSource(){return {connect(){},disconnect(){},start(t,offset){this.startOffset=offset;this.started=true;},stop(){this.stopped=true;}};}};
 const music=new MusicEngine({ctx,unlock(){}});
 const loads=[];
 music.load=(key)=>new Promise(resolve=>loads.push({key,resolve}));
 const resolve=async(key)=>{const load=loads.find(x=>x.key===key&&!x.done);assert.ok(load,key);load.done=true;load.resolve({duration:32});await flush();};
 return {ctx,music,loads,resolve};
}
test('Only unlocked music starts; scene and loop, pause offset, mute, background and volume',async()=>{
 const {ctx,music,loads,resolve}=make();
 assert.equal(loads.length,0);music.unlock();assert.equal(loads[0].key,'menu');await resolve('menu');
 assert.equal(music.status().playing,'menu');assert.ok(music.active.source.loop);
 music.setScene('run');await resolve('run');assert.equal(music.status().playing,'run');
 ctx.currentTime=3.5;music.setScene(null);assert.equal(music.status().playing,null);
 music.setScene('run');await resolve('run');assert.equal(music.active.source.startOffset,3.5);
 music.setPreferences({enabled:true,muted:true,volume:.6}); assert.equal(music.status().playing,null);
 music.setPreferences({enabled:true,muted:false,volume:.6});await resolve('run');assert.equal(music.master.gain.value,.276);
 music.setHidden(true);assert.equal(music.status().playing,null);music.setHidden(false);await resolve('run');
 assert.equal(music.status().playing,'run');music.setScene('boss');await resolve('boss');assert.equal(music.status().playing,'boss');
});
test('Returning to active scene cancels obsolete decode; late completion cannot leak or deadlock',async()=>{
 const {music,loads,resolve}=make();music.unlock();await resolve('menu');
 music.setScene('run');music.setScene('menu');await resolve('run');assert.equal(music.status().playing,'menu');assert.equal(music.status().loading,null);
 music.setScene('run');await resolve('run');assert.equal(music.status().playing,'run');
 music.setScene('boss');music.setPreferences({enabled:false,muted:false,volume:.42});await resolve('boss');assert.equal(music.status().playing,null);
});
