import test from 'node:test';
import assert from 'node:assert/strict';
import {COURSES,TEMPLATES,getCourse,solveCourseProblem,checkQuestion,makeQuestions} from '../src/courseBank.js';
import {generateQuestions} from '../src/mathQuestions.js';
import {mathClockRate,rewardFor} from '../src/mathRun.js';
import {GAME_CONFIG} from '../src/config.js';
import {GameSimulation} from '../src/simulation.js';
import {freshSeed} from '../src/menuSeed.js';
import {normalizeSeed} from '../src/rng.js';
import {solvePrinted} from './reference.mjs';
import {playMath} from './math-driver.mjs';

function* product(ranges,i=0,values=[]) {
  if (i===ranges.length) {yield values;return;}
  const [low,high]=ranges[i];
  for(let k=low;k<=high;k++) yield* product(ranges,i+1,[...values,k]);
}

test('All finite parameter tuples in 80 grade templates agree with a second solution derived from the printed numbers',t=>{
  const summary={};
  for(const [grade,items] of Object.entries(TEMPLATES)){
    assert.equal(items.length,20);
    const stats=summary[grade]={templates:items.length,tuples:0,min:100,max:-100,longestLine:0,domains:[]};
    const unique=new Set();
    const answersByText=new Map();
    for(const [i,{type,ranges}] of items.entries()){
      assert.ok(!unique.has(type)); unique.add(type);
      let count=0;
      for(const args of product(ranges)){
        const problem={type,args};
        const q=solveCourseProblem(grade,i+1,problem);
        const ans=solvePrinted(type,q.text);
        assert.equal(ans,q.answer,grade+' '+type+' '+q.text);
        assert.ok(ans>=-99&&ans<=99 && (grade!=='primary' || ans>=1));
        assert.ok(q.text.split('\n').length<=2);
        assert.doesNotMatch(q.text+q.hint,/undefined|Infinity|NaN|<|>/);
        if (answersByText.has(q.text)) assert.equal(ans,answersByText.get(q.text));
        answersByText.set(q.text,ans);
        stats.longestLine=Math.max(stats.longestLine,...q.text.split('\n').map(x=>x.length));
        stats.min=Math.min(ans,stats.min);stats.max=Math.max(ans,stats.max);
        stats.tuples++;count++;
      }
      assert.ok(count>=2,type);
      stats.domains.push([type,count]);
    }
    stats.printed=answersByText.size;
  }
  t.diagnostic(JSON.stringify(summary));
});

test('Bounds, unknown grades, non-integers, tampered text/options, holes and malformed state are rejected',()=>{
  const types=[null,NaN,Infinity,-Infinity,0,false,{},[],['senior'],'','toString','__proto__','../','PRIMARY'];
  for (const grade of types) {
    assert.throws(()=>getCourse(grade),RangeError);
    assert.throws(()=>makeQuestions('X',grade),RangeError);
  }
  for (const bad of [undefined,null,{},[],NaN,Infinity,'','','<script>']) assert.equal(checkQuestion(bad),false);
  for (const grade of Object.keys(TEMPLATES)){
    const questions=makeQuestions('INVALID',grade);
    for (const q of questions) {
      assert.ok(checkQuestion(q));
      const wrong=q.options.find(n=>n!==q.answer);
      for (const number of [0,-1,NaN,Infinity,20.1,21,null,'1']) {
        assert.throws(()=>solveCourseProblem(grade,number,q.problem),RangeError);
        assert.equal(checkQuestion({...q,number}),false);
      }
      for (const options of [null,[],[q.answer],[wrong,wrong],[q.answer,q.answer],[q.answer,100],
        [q.answer,-100],[q.answer,-0],[q.answer,.5],[q.answer,'3'],[q.answer,NaN],[,q.answer],[q.answer,wrong,wrong]]) {
        assert.equal(checkQuestion({...q,options}),false);
      }
      for (const patch of [{tier:10},{text:q.text+'1'},{hint:''},{topic:''},{answer:wrong},{solution:q.text},{grade:'constructor'},
        {problem:null},{problem:{type:q.problem.type,args:new Array(q.problem.args.length)}}])
        assert.equal(checkQuestion({...q,...patch}),false);
      const r=TEMPLATES[grade][q.number-1].ranges;
      for (let k=0;k<r.length;k++) {
        for (const x of [r[k][0]-1,r[k][1]+1,NaN,Infinity,-0,.5,'1',null,undefined]) {
          const args=q.problem.args.slice(); args[k]=x;
          assert.equal(checkQuestion({...q,problem:{type:q.problem.type,args}}),false);
        }
      }
    }
  }
});

test('Menu seed fallback is bounded even with blocked storage or repeated draws. Hand input stays reproducible',()=>{
  assert.equal(normalizeSeed('  eDu-赛道  '),'EDU-赛道');
  assert.equal(normalizeSeed('abcdefghijklmnopqrstuvwxyz'),'ABCDEFGHIJKLMNOPQRSTUVWX');
  assert.match(normalizeSeed('   '),/^STAR-[A-Z2-9]{4}$/);
  const crypto=Object.getOwnPropertyDescriptor(globalThis,'crypto');
  const session=Object.getOwnPropertyDescriptor(globalThis,'sessionStorage');
  const random=Math.random;
  try {
    const store=new Map();
    Object.defineProperty(globalThis,'sessionStorage',{configurable:true,value:{getItem:k=>store.get(k),setItem:(k,v)=>store.set(k,v)}});
    Object.defineProperty(globalThis,'crypto',{configurable:true,value:{getRandomValues:bytes=>bytes.fill(0)}});
    assert.equal(freshSeed(),'STAR-AAAAAA');
    assert.equal(freshSeed('star-aaaaab'),'STAR-AAAAAC');
    Object.defineProperty(globalThis,'sessionStorage',{configurable:true,get:()=>{throw Error('blocked');}});
    Object.defineProperty(globalThis,'crypto',{configurable:true,value:undefined});
    Math.random=()=>0;
    assert.equal(freshSeed('star-aaaa'),'STAR-AAAB');
  } finally {
    Math.random=random;
    if(crypto) Object.defineProperty(globalThis,'crypto',crypto);else delete globalThis.crypto;
    if(session) Object.defineProperty(globalThis,'sessionStorage',session);else delete globalThis.sessionStorage;
  }
  for (const seed of ['  a b  ','星火🚀','0',0,'<img src=x>','x'.repeat(600),null,undefined,' '.repeat(20)]){
    const s=new GameSimulation({seed,mode:'math',grade:'senior'});
    assert.ok(s.seed.length>0&&s.seed.length<=24);
    assert.deepEqual(s.math.questions.map(q=>q.text),makeQuestions(s.seed,'senior').map(q=>q.text));
    s.reset();
    assert.equal(s.math.grade,'senior');
  }
});

test('All 20 read windows follow course timings without shrinking late in a run. Pause and boss operate at the original rates',t=>{
  const timings={};
  for(const grade of Object.keys(COURSES)){
    const sim=new GameSimulation({mode:'math',grade,seed:'READ-WINDOW'});
    const seconds=[];
    for (const q of sim.math.questions) {
      const reading={math:{activeAt:()=>q}};
      const duration=(q.z-GAME_CONFIG.GATES.TRIGGER_Z_TOLERANCE-q.from)/GAME_CONFIG.ROAD.BASE_SPEED;
      const standard=duration/mathClockRate(reading);
      const relaxed=duration/mathClockRate(reading,true);
      if (grade!=='classic') {
        assert.ok(Math.abs(standard-getCourse(grade).seconds[q.tier-1])<1e-8);
        assert.ok(standard>=7);
        if(seconds.length) assert.ok(standard+.001>=seconds.at(-1));
      } else assert.ok(standard>4.7);
      assert.ok(Math.abs(standard-.7*relaxed)<1e-8);
      seconds.push(+standard.toFixed(3));
      assert.equal(mathClockRate({...reading,boss:{active:true}},true),1);
    }
    timings[grade]=seconds;
    sim.start();sim.step();sim.togglePause(); const frozen=JSON.stringify(sim);
    for(let i=0;i<80;i++) sim.step();
    assert.equal(JSON.stringify(sim),frozen);
  }
  assert.equal(mathClockRate({},true),1);
  t.diagnostic(JSON.stringify(timings));
});

test('Identical legacy questions. Per-grade tracks share combat schedules, use independent questions and preserve rewards and masks',()=>{
  for(let i=0;i<100;i++){
    const seed='PARITY-'+i;
    assert.deepEqual(generateQuestions(seed),makeQuestions(seed,'classic'));
    const orig=new GameSimulation({mode:'math',seed});
    for(const grade of Object.keys(TEMPLATES)) {
      const sim=new GameSimulation({mode:'math',grade,seed});
      assert.equal(sim.math.grade,grade);
      for(const key of ['enemies','crates','boss','obstacles']) assert.deepEqual(sim[key],orig[key]);
      assert.equal(sim.gates.length,40);
      for (const q of sim.math.questions) {
        assert.deepEqual(sim.gates.filter(g=>g.pairId===q.number).map(g=>g.value),q.options);
        assert.equal(q.z,orig.math.questions[q.number-1].z);
      }
      const before=JSON.stringify(sim.math.questions);
      sim.reset(seed,'math');assert.equal(JSON.stringify(sim.math.questions),before);
      sim.reset(seed,'normal');assert.equal(sim.math,null);
      sim.reset(seed,'endless');assert.equal(sim.math,null);
    }
  }
});

test('Four grade routes with perfect and 15/20 play, repeated crossing, missed answers, stars, points, enemy phases and deterministic rerun',t=>{
  const output={};
  for (const grade of Object.keys(TEMPLATES)) {
    const runs=output[grade]={played:0,wins:0,minimumHP:100};
    for(let i=0;i<20;i++) for(const missed of [[],[1,5,11,16,20]]){
      function run() {
        const s=new GameSimulation({mode:'math',grade,seed:'FLY-'+i});
        s.start();
        for(let tick=0;tick<20000 && s.state==='playing';tick++){
          s.setTargetLane(playMath(s,missed,true));s.step();
        }
        const result=s.getSummary(), m=result.math;
        assert.equal(m.grade,grade);
        assert.equal(m.answered,20);assert.equal(result.gatesPassed,20);
        assert.equal(m.correct,20-missed.length);assert.equal(m.stars,missed.length?1:3);
        assert.deepEqual(m.mistakes.map(x=>x.number),missed);
        assert.equal(result.state,'victory');assert.equal(result.bossesDefeated,1);
        let chain=0,points=0;
        for(const answer of s.math.history){
          if(missed.includes(answer.number)){
            assert.equal(answer.delta,0);assert.equal(answer.points,0);chain=0;
          }else {
            const r=rewardFor(Math.ceil(answer.number/5),chain++);
            assert.equal(answer.delta,r.army);assert.equal(answer.points,r.points);points+=r.points;
          }
        }
        assert.equal(m.points,points);
        if(!missed.length) {assert.equal(m.armyGain,468);assert.equal(m.points,1820);}
        return result;
      }
      const outcome=run();
      if(i===0) assert.deepEqual(run(),outcome);
      runs.played++;runs.wins+=Number(outcome.state==='victory');
      runs.minimumHP=Math.min(runs.minimumHP,outcome.heroHp);
    }
  }
  t.diagnostic(JSON.stringify(output));
});
