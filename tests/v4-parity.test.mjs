// 从交付 ZIP 留存的 V4 代码加载原仿真。对两版发送相同输入，核对全局状态和每次回调。
import test, {after} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {createHash} from 'node:crypto';
import {legacyFiles, root} from './browser-kit.mjs';
import {chooseLane} from './driver.mjs';
import {GameSimulation as Version5} from '../src/simulation.js';

const fixture = mkdtempSync(join(tmpdir(),'star-legion-v4-parity-'));
after(() => rmSync(fixture, {recursive:true, force:true}));
mkdirSync(join(fixture,'src'));
writeFileSync(join(fixture,'package.json'), '{"type":"module"}');
for (const [file, contents] of Object.entries(legacyFiles('4'))) {
  if (/^src\/\w+\.js$/.test(file)) writeFileSync(join(fixture,file), contents);
}
const {GameSimulation: Version4} = await import(pathToFileURL(join(fixture,'src/simulation.js')));

test('V4 original art, runtime atlases and provenance have identical SHA-256', () => {
  const lines=readFileSync(join(root,'tests/fixtures/v4-art.sha256'),'utf8').trim().split('\n');
  assert.equal(lines.length,35);
  for (const line of lines) {
    const [digest, file]=line.split('  ');
    assert.equal(createHash('sha256').update(readFileSync(join(root,file))).digest('hex'),digest,file);
  }
});

function compare(mode,seed,policy) {
  const eventsA = [], eventsB = [];
  const record = events => (name,payload) => events.push(JSON.stringify([name,payload]));
  const a = new Version4({mode,seed,onEvent:record(eventsA)});
  const b = new Version5({mode,seed,onEvent:record(eventsB)});
  const verify = tick => {
    assert.equal(b.math, null);
    const {math, ...classic} = b;
    assert.deepEqual(classicSummary(classic),classicSummary(a), `${mode} ${seed} ${policy} tick ${tick}`);
    assert.deepEqual(a.getSummary(),b.getSummary());
    assert.deepEqual(eventsB,eventsA);
    eventsA.length = eventsB.length = 0;
  };
  function classicSummary(sim) {
    // 除了新模式标记，没有屏蔽计时、粒子、敌人、道具、随机状态或得分。
    return JSON.stringify(sim);
  }
  verify(0);
  a.start(); b.start();
  let tick=0;
  const cap=mode==='normal'?18000:27000;
  while (a.state==='playing' && a.bossesDefeated<2 && tick<cap) {
    if (policy==='driver') {
      const lane=chooseLane(a);
      a.setTargetLane(lane); b.setTargetLane(lane);
    } else if (policy==='drag' && tick%47===0) {
      const x=Math.sin(tick/83);
      // 对照相同的合法选道指令。5.0.0 的中线停留另有独立实测。
      const lane = Math.abs(x) <= 1e-9 ? Number(a.player.targetX > 0) : Number(x > 0);
      a.setTargetLane(lane); b.setTargetX(x);
    }
    if (tick===1024) {
      a.pause(); b.pause();
      a.step(); b.step();
      verify(tick);
      a.start(); b.start();
    }
    a.step(); b.step(); tick++;
    assert.equal(a.state,b.state);
    assert.equal(a.distance,b.distance);
    assert.equal(a.player.army,b.player.army);
    assert.equal(a.player.hp,b.player.hp);
    assert.equal(a.rng.state,b.rng.state);
    assert.equal(a.stats.score,b.stats.score);
    if (tick%120===0) verify(tick);
  }
  verify(tick);
  assert.ok(tick<cap);
  return [tick,b.getSummary()];
}

for (const mode of ['normal','endless']) {
  test(`V4 and V5 ${mode} runs match through combat, pause, death, win and/or the next giant`, t => {
    const runs = [['STAR-2026','driver'],['STAR-2026','idle'],['  星轨-9  ','drag'],
      ['TEST-42','driver'],['BOOT-13','idle'],['ENDLESS-99','driver']];
    const result = runs.map(([seed,policy])=>compare(mode,seed,policy));
    const [ticks,classic]=result[0];
    if (mode==='normal') {
      assert.equal(classic.state,'victory');
      assert.equal(classic.score,4776);
      assert.equal(classic.finalArmy,2668);
      assert.equal(classic.gatesPassed,36);
      assert.equal(result[1][1].state,'defeat');
    } else {
      assert.equal(classic.state,'playing');
      assert.equal(classic.bossesDefeated,2);
    }
    t.diagnostic(JSON.stringify({mode, runs:runs.length, totalTicks:result.reduce((n,[t])=>n+t,0), ticks,classic,
      outcomes:result.map(([,r])=>[r.state,r.bossesDefeated])}));
  });
}
