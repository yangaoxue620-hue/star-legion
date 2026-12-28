import test from 'node:test';
import assert from 'node:assert/strict';
import {ResumeClock} from '../src/resumeClock.js';
import {GameSimulation} from '../src/simulation.js';

test('resume shows 3, 2, 1 for at least a second each, ignores duplicate starts and stale timestamps',()=>{
  const c=new ResumeClock();
  assert.equal(c.begin(NaN),false);
  assert.equal(c.begin(100),true);
  assert.equal(c.begin(300),false);
  for (const [time,digit] of [[50,3],[1099.999,3],[1100,2],[2099,2],[2100,1],[3099,1],[3100,0],[4000,0]]) {
    c.tick(time);assert.equal(c.digit,digit);
  }
  assert.equal(c.active,false);
});
test('no skipped digits on stalled frames, no queued lane after cancel, full buffer after retry',()=>{
  const c=new ResumeClock();
  c.begin(100);c.choose(0);c.choose(1);c.choose(-1);
  assert.equal(c.lane,1);c.tick(15000);assert.equal(c.digit,2);
  c.tick(Infinity);assert.equal(c.digit,2);
  c.cancel();c.choose(1);assert.equal(c.lane,null);
  assert.equal(c.tick(30000),false);
  c.begin(31000);assert.equal(c.digit,3);
  c.tick(31999);assert.equal(c.digit,3);assert.equal(c.lane,null);
});
for(const mode of ['normal','endless','math'])test(mode+' remains byte-identical while paused, including preselection',()=>{
  const s=new GameSimulation({seed:'STAR-2026',mode,grade:'junior'});
  s.start();for(let i=0;i<120;i++)s.step();
  s.pause();const saved=JSON.stringify(s);
  const c=new ResumeClock();c.begin(0);
  for(let ms=0;ms<3000;ms+=10) {
    c.tick(ms);c.choose(Number(ms>1400));s.step();
    assert.ok(c.active);
  }
  assert.equal(JSON.stringify(s),saved);
  assert.equal(c.lane,1);
});
