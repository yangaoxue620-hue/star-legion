// V5.1.1 回归。横向动画可以穿过中线，目标只能是两条车道的中心。
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import {pathToFileURL} from 'node:url';
import {legacyFiles,root} from './browser-kit.mjs';
import {GameSimulation} from '../src/simulation.js';
import {GAME_CONFIG} from '../src/config.js';
import {APP_VERSION} from '../src/version.js';
import {createGate} from '../src/entities.js';
import {chooseLane} from './driver.mjs';
import {playMath} from './math-driver.mjs';

const modes=['normal','endless','math'];
const {LEFT_LANE_X:L,RIGHT_LANE_X:R}=GAME_CONFIG.ROAD;
const make=mode=>new GameSimulation({mode,seed:'STAR-2026'});
const legal=x=>assert.ok(x===L || x===R,'Illegal steering target '+x);

test('Only two legal targets in all modes, including near zero, exact ties and bad input',()=>{
  for(const mode of modes){
    const s=make(mode);
    for(const start of [0,1]){
      for(const value of [-99,-.78,-.5,-.002,-.0000001,-0,0,.0000001,.001282051,.5,.78,99,NaN,Infinity,-Infinity]){
        s.setTargetLane(start);s.setTargetX(value);
        assert.equal(s.player.targetX,Number.isFinite(value)&&value!==0 ? (value>0?R:L) : start?R:L);
        s.setTargetX(0);legal(s.player.targetX);
      }
    }
    s.setTargetLane(0);s.nudgeTargetX(.5);assert.equal(s.player.targetX,L);
    s.nudgeTargetX(.5001);assert.equal(s.player.targetX,R);
    s.nudgeTargetX(-.5);assert.equal(s.player.targetX,R);
    s.nudgeTargetX(-.5001);assert.equal(s.player.targetX,L);
  }
});

test('Recover old continuous targets, survive pause and reset without restoring a midline',()=>{
  for(const mode of modes)for(const side of [0,1]){
    const s=make(mode);s.start();
    const x=side?R:L;
    s.player.lane=side;s.player.x=0;s.player.targetX=0;
    s.hitStopTimer=.03;
    s.step();assert.equal(s.player.targetX,x);
    s.pause();const t=s.time;for(let i=0;i<20;i++)s.step();
    assert.equal(s.time,t);assert.equal(s.player.targetX,x);
    s.start();for(let i=0;i<60;i++)s.step();
    assert.ok(Math.abs(s.player.x-x)<1e-7);
    for(const bad of [NaN,Infinity,-Infinity,1e-4,-1e-4,.78,-.78]){
      s.player.targetX=bad;s.step();legal(s.player.targetX);
      assert.ok(Number.isFinite(s.player.x));
    }
    s.reset();assert.equal(s.player.x,L);assert.equal(s.player.targetX,L);
  }
});

test('A legal change interpolates, crosses once and settles without overshoot or drift',()=>{
  for(const mode of modes){
    const s=make(mode);s.start();
    for(const lane of [1,0,1]){
      const dest=lane?R:L;
      s.setTargetLane(lane);
      let prior=s.getActiveLane(),crossed=0;
      for(let i=0;i<70;i++){
        const before=s.player.x;
        s.step();
        assert.equal(s.player.targetX,dest);
        assert.ok(s.player.x>=L && s.player.x<=R);
        assert.ok(Math.abs(dest-s.player.x)<=Math.abs(dest-before));
        if(i===0)assert.ok(s.player.x>L && s.player.x<R && s.player.x!==dest);
        if(s.getActiveLane()!==prior)crossed++;
        prior=s.getActiveLane();
      }
      assert.ok(Math.abs(s.player.x-dest)<1e-7);
      assert.equal(crossed,1);
    }
  }
});

test('Gate crossing uses the actual side, breaks an exact tie by selected lane, never pays twice',()=>{
  for(const mode of ['normal','endless'])for(const x of [-.001,0,.001])for(const target of [0,1]){
    const s=make(mode);s.start();
    const pair=[3,7].map((value,lane)=>createGate({pairId:71,z:50,lane,op:'add',value}));
    s.gates=pair;s.distance=50;s.player.army=10;s.player.x=x;s.setTargetLane(target);
    const chosen=x===0?target:Number(x>0);
    assert.equal(s.getActiveLane(),chosen);
    s._updateGates(1/60);
    assert.equal(pair[chosen].triggered,true);assert.ok(pair.every(g=>g.pairLocked));
    assert.equal(s.player.army,chosen?17:13);
    for(let i=0;i<30;i++){s.player.x=i%2?-.001:.001;s.setTargetLane(i%2);s._updateGates(1/60);}
    assert.equal(s.stats.gatesPassed,1);assert.equal(s.player.army,chosen?17:13);
    assert.equal(pair.filter(g=>g.triggered).length,1);
  }
});

test('A math pair can credit only the chosen answer and never grants the sibling reward',()=>{
  for(const x of [-.001,0,.001])for(const target of [0,1]){
    const s=make('math');s.start();
    const q=s.math.next,pair=s.gates.filter(g=>g.pairId===q.number);
    const lane=x===0?target:Number(x>0),good=q.options[lane]===q.answer;
    s.distance=q.z;s.player.x=x;s.setTargetLane(target);
    s._updateGates(1/60);
    s.player.x=lane?L:R;s.setTargetLane(1-lane);s._updateGates(1/60);
    assert.equal(s.math.history.length,1);
    assert.equal(s.math.history[0].chosen,q.options[lane]);
    assert.equal(s.stats.gatesPassed,1);assert.equal(s.math.points,good?40:0);
    assert.equal(s.player.army,good?17:5);assert.equal(s.player.hp,100);
    assert.ok(pair.every(g=>g.pairLocked));
    assert.deepEqual(pair.map(g=>g.triggered),[lane===0,lane===1]);
  }
});

test('Repeated center reversals at natural gate positions cannot skip a pair in any mode',()=>{
  for(const mode of modes){
    const s=make(mode);s.start();
    const pairs=[...new Set(s.gates.map(g=>g.pairId))].slice(0,5).map(id=>s.gates.filter(g=>g.pairId===id));
    assert.equal(pairs.length,5);
    for(let i=0;i<5;i++){
      const pair=pairs[i];assert.equal(pair.length,2);
      for(let tick=0;tick<950 && s.stats.gatesPassed===i;tick++){
        s.setTargetX([-.01,.01,0,.001,-.001][tick%5]);s.step();legal(s.player.targetX);
      }
      assert.equal(s.stats.gatesPassed,i+1,mode+' pair '+i);
      assert.equal(pair.filter(g=>g.triggered).length,1);
      assert.equal(pair.find(g=>g.triggered).lane,s.getActiveLane());
      assert.ok(pair.every(g=>g.pairLocked));
      if(s.math)assert.equal(s.math.history.length,i+1);
    }
  }
});

test('5.0.0 and 5.1.1 produce identical trajectories, states and outcomes for legal lane inputs',async t=>{
  const temp=fs.mkdtempSync(path.join(os.tmpdir(),'legion-500-'));
  const legacy=legacyFiles('5');
  try{
    fs.writeFileSync(path.join(temp,'package.json'),'{"type":"module"}');
    fs.mkdirSync(path.join(temp,'src'));
    for(const [file,code] of Object.entries(legacy)){
      if(!/^src\/\w+\.js$/.test(file))continue;
      fs.writeFileSync(path.join(temp,file),code);
      if(!['src/main.js','src/simulation.js','src/version.js','src/menus.js','src/mathHud.js','src/mathRun.js'].includes(file)){
        assert.equal(fs.readFileSync(path.join(root,file),'utf8').replaceAll('?v='+APP_VERSION,'?v=5.0.0'),code,file);
      }
    }
    const {GameSimulation:Old}=await import(pathToFileURL(path.join(temp,'src/simulation.js')).href);
    const sample=[];
    for(const mode of modes){
      const a=new Old({seed:'STAR-2026',mode}),b=make(mode);a.start();b.start();
      let ticks=0;
      while(a.state==='playing' && a.bossesDefeated<2 && ticks<24000){
        const lane=mode==='math'?playMath(a,[2,6,11,14,19]):chooseLane(a);
        a.setTargetLane(lane);b.setTargetLane(lane);
        a.step();b.step();ticks++;
        assert.equal(a.player.x,b.player.x);assert.equal(a.player.targetX,b.player.targetX);
        assert.equal(a.state,b.state);assert.equal(a.stats.score,b.stats.score);
        if(ticks%120===0)assert.equal(JSON.stringify(b),JSON.stringify(a));
      }
      assert.ok(ticks<24000);assert.deepEqual(a.getSummary(),b.getSummary());
      assert.equal(a.bossesDefeated,mode==='endless'?2:1);
      sample.push({mode,ticks,state:b.state,score:b.stats.score,gates:b.stats.gatesPassed});
    }
    t.diagnostic(JSON.stringify({legalInputs:sample}));
  }finally{fs.rmSync(temp,{recursive:true,force:true});}
});

