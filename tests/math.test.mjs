import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,readdirSync} from 'node:fs';
import {join} from 'node:path';
import {root} from './browser-kit.mjs';
import {GAME_CONFIG} from '../src/config.js';
import {GameSimulation} from '../src/simulation.js';
import {LESSONS, QUESTION_COUNT, generateQuestions, solveProblem, verifyQuestion} from '../src/mathQuestions.js';
import {MathRun, generateMathTrack, rewardFor, starCount, FEEDBACK_SECONDS, RELAXED_RATE} from '../src/mathRun.js';
import {playMath} from './math-driver.mjs';

// 独立判定 1～99 的每个候选。用逆运算和等式代入，避开复用出题器里的解。
function accepts({type,a,b,c}, value) {
  switch (type) {
    case 'add': return value - b === a;
    case 'subtract': return value + b === a;
    case 'multiply': return value / a === b;
    case 'divide': return value * b === a;
    case 'priority': return (value - a) / b === c;
    case 'brackets': return value / c - b === a;
    case 'square': return Math.sqrt(value) === a;
    case 'root': return value ** 2 === a;
    case 'timesRoot': return (value / a) ** 2 === b;
    case 'timesPower': return value / a + c === b ** 2;
    case 'shift': return value + a === b;
    case 'scale': return value * a === b;
    case 'cube': return a * a * a === value;
    case 'linear': return a * value + b === c;
    case 'grouped': return a * (value + b) === c;
    case 'linearMinus': return a * value - b === c;
    case 'log': return value <= 6 && a ** value === b;
    case 'logPlus': return value - c <= 6 && a ** (value - c) === b;
    case 'rootPlus': return value > b * b && (value - b * b) ** 2 === a;
    case 'powerRoot': return b ** 2 > value / a && (b ** 2 - value / a) ** 2 === c;
    default: throw new Error('Unverified question type '+type);
  }
}

test('2,000 seeds · 40,000 questions independently checked for exactly one solution and two different lanes', t => {
  let left = 0, big = 0, maxChars = 0, total = 0;
  const types = new Set(), seen = new Set();
  for(let i=0; i<2000; i++) {
    const questions = generateQuestions('VERIFY-'+i);
    assert.equal(questions.length, 20);
    assert.equal(new Set(questions.map(q=>q.text)).size,20);
    let prior = -1, run = 0;
    questions.forEach((q,index) => {
      assert.equal(q.number,index + 1);
      assert.equal(q.tier,1 + Math.floor(index/5));
      assert.equal(q.problem.type,LESSONS[q.tier-1].types[index%5]);
      assert.ok(verifyQuestion(q));
      assert.ok(Object.isFrozen(q) && Object.isFrozen(q.options) && Object.isFrozen(q.problem));
      assert.ok(q.text.length<=15);
      assert.match(q.text,/^[0-9xlog+×÷−= ()√²³₂₃]+$/u);
      assert.doesNotMatch(q.solution+' '+q.hint, /NaN|Infinity|undefined|\d{3}/);
      const valid = [];
      for (let n=1; n<=99; n++) if(accepts(q.problem, n)) valid.push(n);
      assert.deepEqual(valid,[q.answer]);
      assert.equal(q.options.filter(n => accepts(q.problem,n)).length,1);
      const lane = q.options.indexOf(q.answer);
      run = prior===lane ? run+1 : 1;
      prior = lane;
      assert.ok(run <= 3);
      if (!lane) left++;
      if (q.answer > q.options[1-lane]) big++;
      types.add(q.problem.type);
      seen.add(q.text);
      maxChars = Math.max(maxChars,q.text.length);
      total++;
    });
  }
  assert.equal(total,40000);
  assert.equal(types.size,20);
  assert.ok(left/total > .48 && left/total < .52);
  assert.ok(big/total > .45 && big/total < .55);
  t.diagnostic(JSON.stringify({types:types.size,questions:total,maxChars,leftCorrect:left,largerCorrect:big,distinct:seen.size}));
});

test('Worked examples are exact and use conventional grouping, indices and equations', () => {
  for(const [type,a,b,c,text,answer] of [
    ['timesPower',2,3,2,'2 × (3² − 2)',14],
    ['timesRoot',2,64,0,'2 × √64',16],
    ['priority',2,3,4,'2 + 3 × 4',14],
    ['brackets',2,3,4,'(2 + 3) × 4',20],
    ['linear',3,2,17,'3x + 2 = 17',5],
    ['grouped',3,2,18,'3(x + 2) = 18',4],
    ['log',2,16,0,'log₂(16)',4],
    ['logPlus',3,81,3,'log₃(81) + 3',7],
  ]) {
    const proof = solveProblem({type,a,b,c});
    assert.equal(proof.text,text);
    assert.equal(proof.answer,answer);
  }
});

test('Reject unsafe numeric domains, invalid schemas, duplicate or tampered options, and text injection', () => {
  for(const bad of [NaN,Infinity,-Infinity,1e100,0,-1,1.25,null,[],{},'2','1+1',Number.MAX_SAFE_INTEGER]) {
    assert.throws(() => solveProblem({type:'add',a:bad,b:2}));
  }
  for(const [type,a,b,c] of [
    ['divide',1,0],['divide',8,3],['log',1,8],['log',2,0],['log',2,7],['log',3,8],
    ['root',24],['root',0],['timesRoot',2,-4],['scale',0,6],['shift',6,4],
    ['grouped',2,3,5],['linear',2,4,5],['linearMinus',3,4,6],['cube',5],
    ['timesPower',4,9,1],['powerRoot',2,2,64],['unknown',1],['7*7',7],
  ]) assert.throws(()=>solveProblem({type,a,b,c}), type);
  const q = generateQuestions('SAFE')[0];
  const [a,b] = q.options;
  for (const options of [[a,a],[b,b],[],[a],[a,b,a],[0,b],[1e99,b],[Infinity,b],[NaN,b],['2',b],[a,null],undefined]) {
    assert.equal(verifyQuestion({...q,options}),false);
  }
  assert.equal(verifyQuestion({...q,answer:q.answer+1}),false);
  assert.equal(verifyQuestion({...q,text:'10 <img src=x>'}),false);
  assert.equal(verifyQuestion({...q,solution:'?'}),false);
  assert.equal(verifyQuestion(null),false);
  for(const file of readdirSync(join(root,'src'))) {
    assert.doesNotMatch(readFileSync(join(root,'src',file),'utf8'),/\b(?:eval|Function)\s*\(/);
  }
  const hostile = new GameSimulation({mode:'math',seed:'<b>6*7</b>'});
  assert.ok(hostile.math.questions.every(q => verifyQuestion(q) && !q.text.includes('<')));
});

test('Question, option, enemy, crate and boss streams are seeded, reproducible and independent from classic play', () => {
  const mk = seed => new GameSimulation({mode:'math',seed});
  const a=mk('星星-alpha'), b=mk('  星星-ALPHA  '), c=mk('星星-beta');
  for(const key of ['gates','enemies','crates','obstacles','boss','math']) assert.deepEqual(a[key],b[key]);
  assert.notDeepEqual(a.math.questions,c.math.questions);
  assert.notDeepEqual(a.enemies,c.enemies);
  const frozen = JSON.stringify(a.math.questions);
  a.start();
  for(let i=0;i<1200;i++)a.step();
  a.reset('STAR-2026','normal');
  assert.equal(a.math,null);
  const old=new GameSimulation({mode:'normal',seed:'STAR-2026'});
  assert.deepEqual(a.getSummary(),old.getSummary());
  assert.deepEqual(a.gates,old.gates);
  a.reset('星星-alpha','math');
  assert.equal(JSON.stringify(a.math.questions),frozen);
  assert.equal(a.math.history.length,0);
  assert.equal(a.math.points,0);
  a.reset('STAR-2026','endless');
  assert.equal(a.math,null);
  assert.deepEqual(a.gates,new GameSimulation({mode:'endless',seed:'STAR-2026'}).gates);
});

test('Track respects reading time, safe approach, tier spacing and isolated boss HP for 200 seeds', t => {
  const {BASE_SPEED}=GAME_CONFIG.ROAD;
  const {TRIGGER_Z_TOLERANCE}=GAME_CONFIG.GATES;
  const windows=[];
  for (let i=0;i<200;i++) {
    const track=generateMathTrack('ROAD-'+i);
    assert.equal(track.gates.length,40);
    assert.equal(track.boss.maxHp,34000);
    assert.equal(GAME_CONFIG.BOSS.BASE_HP,68000);
    for (const q of track.questions) {
      const pair = track.gates.filter(g=>g.pairId===q.number);
      assert.equal(pair.length,2);
      assert.deepEqual(pair.map(g=>g.lane),[0,1]);
      assert.deepEqual(pair.map(g=>g.value),q.options);
      assert.ok(pair.every(g=>!g.shootable && g.op==='answer' && g.z===q.z));
      const seconds=(q.z - q.from - TRIGGER_Z_TOLERANCE) / BASE_SPEED;
      assert.ok(seconds >= 4.76 && seconds / RELAXED_RATE >= 6.8);
      if (i===0) windows.push(+seconds.toFixed(3));
      for(const o of [...track.obstacles,...track.crates,...track.enemies]) {
        assert.ok(Math.abs(o.z-q.z)>=40);
      }
    }
    assert.equal(track.questions.at(-1).z,2277);
    assert.ok((track.boss.z - GAME_CONFIG.BOSS.STANDOFF_Z - 2277) / BASE_SPEED > FEEDBACK_SECONDS);
  }
  t.diagnostic('Standard seconds per decision after feedback '+windows.join(', '));
});

test('Rewards double every third correct answer, break cleanly on a miss and reject non-finite stats', () => {
  assert.equal(QUESTION_COUNT,20);
  assert.deepEqual([0,11,12,15,16,19,20].map(starCount),[0,0,1,1,2,2,3]);
  for (const n of [-1,21,1.1,Infinity,NaN]) assert.throws(()=>starCount(n));
  for (let tier=1;tier<=4;tier++) {
    assert.deepEqual(rewardFor(tier,0),{army:8+4*tier,points:20*(tier+1),double:false});
    assert.deepEqual(rewardFor(tier,2),{army:16+8*tier,points:40*(tier+1),double:true});
    assert.equal(rewardFor(tier,3).double,false);
    assert.equal(rewardFor(tier,5).double,true);
  }
  for (const [tier,streak] of [[0,1],[5,2],[4,-1],[2,20],[1,NaN],[Infinity,1],[1,2.5]]) assert.throws(()=>rewardFor(tier,streak));
  const track=generateMathTrack('BONUS');
  const run=new MathRun(track.questions);
  const first=track.gates.find(g=>g.value===run.next.answer);
  for(const army of [-1,NaN,1.1,1000,Infinity]) assert.throws(()=>run.settle(first,army,1));
  assert.throws(()=>run.settle(first,3,NaN));
  assert.throws(()=>run.settle({...first,value:11+first.value},3,1));
  assert.equal(run.history.length,0);
  const gain=run.settle(first,997,1);
  assert.equal(gain.nextArmy,999);
  assert.equal(gain.delta,2);
  assert.throws(()=>run.settle(first,999,2));
  assert.equal(run.history.length,1);
});

test('Original crossing semantics · one gate only, actual lane, preview lock, miss fairness, pause and replay', () => {
  const events=[];
  const s=new GameSimulation({mode:'math',seed:'STAR-2026',onEvent:(name,payload)=>{
    if(name==='gate_negative'||name==='gate_positive')events.push({name,...payload});
  }});
  // 隔离穿门结算，使同时打破补给或碰撞不会污染比较。
  s.enemies.length=s.crates.length=s.obstacles.length=0;
  s.start();
  const seq=[true,false,true,true,true,false];
  for(const [index,good] of seq.entries()) {
    const q=s.math.next;
    const before=s.player.army, hp=s.player.hp, points=s.math.points;
    const side=q.options.indexOf(q.answer) ^ Number(!good);
    const gates=s.gates.filter(g=>g.pairId===q.number);
    s.setTargetLane(side);
    while(s.distance<q.z-2)s.step();
    assert.equal(s.math.activeAt(s.time),q);
    s.pause();
    const clock=s.time, d=s.distance;
    for(let i=0;i<300;i++)s.step();
    assert.equal(s.time,clock);
    assert.equal(s.distance,d);
    assert.equal(s.math.history.length,index);
    s.start();
    while(s.stats.gatesPassed<=index)s.step();
    assert.equal(events.length,index+1);
    assert.equal(events[index].name,good?'gate_positive':'gate_negative');
    assert.equal(events[index].gate.lane,side);
    assert.equal(s.player.hp,hp);
    assert.equal(s.player.army-before,good ? (index===4 ? 24 : 12) : 0);
    assert.equal(s.math.points-points,good ? (index===4 ? 80 : 40) : 0);
    assert.equal(s.math.streak,[1,0,1,2,3,0][index]);
    assert.ok(gates.every(g=>g.pairLocked));
    assert.equal(gates.filter(g=>g.triggered).length,1);
    s.pause();
    for(let i=0;i<150;i++)s.step();
    assert.equal(s.math.activeAt(s.time),null);
    s.start();
    for(let n=0;n<80;n++){s.setTargetLane(n%2);s.step();}
    assert.equal(s.math.activeAt(s.time),null);
    for(let n=0;n<6;n++)s.step();
    assert.equal(s.math.activeAt(s.time),s.math.next);
    assert.equal(s.math.history.length,index+1);
  }
  const summary=s.getSummary().math;
  assert.equal(summary.correct,4);
  assert.equal(summary.bestStreak,3);
  assert.equal(summary.points,200);
  assert.equal(summary.armyGain,60);
  assert.deepEqual(summary.mistakes.map(q=>q.number),[2,6]);
  s.reset(); s.start();
  assert.equal(s.math.streak,0);
  assert.equal(s.stats.gatesPassed,0);
  assert.equal(s.math.activeAt(s.time).number,1);
  assert.equal(s.math.feedbackUntil,0);
});

function play(seed,miss,dodge=true,idle=false) {
  const s = new GameSimulation({mode:'math',seed});
  let arrival=null;
  s.start();
  for (let i=0;i<60*300 && s.state==='playing';i++) {
    if(!idle)s.setTargetLane(playMath(s,miss,dodge));
    s.step();
    if(s.boss.active && arrival===null)arrival=s.player.army;
    assert.ok(Number.isSafeInteger(s.player.army) && s.player.army>=0 && s.player.army<=999);
    assert.ok(Number.isSafeInteger(s.stats.score) && s.stats.score>=0);
    assert.ok(Number.isFinite(s.player.hp) && Number.isFinite(s.boss.hp));
  }
  return {...s.getSummary(),arrival};
}

test('Default route · perfect play, missed choices, idle defeat, independent runs with identical steering', t => {
  const perfect=play('STAR-2026',[]);
  const partial=play('STAR-2026',[2,4,6,8,10,12,14,16,18,20]);
  const idle=play('STAR-2026',[],false,true);
  assert.equal(perfect.state,'victory');
  assert.equal(perfect.math.correct,20);
  assert.equal(perfect.math.points,1820);
  assert.equal(perfect.math.armyGain,468);
  assert.equal(perfect.math.stars,3);
  assert.equal(partial.math.correct,10);
  assert.equal(partial.state,'victory');
  assert.ok(partial.arrival<perfect.arrival);
  assert.ok(partial.elapsedTime>perfect.elapsedTime);
  assert.ok(partial.score<perfect.score);
  assert.equal(idle.state,'defeat');
  assert.equal(idle.heroHp,0);
  assert.deepEqual(play('STAR-2026',[]),perfect);
  t.diagnostic(JSON.stringify([perfect,partial,idle].map(({state,elapsedTime,arrival,score,math})=>({state,elapsedTime,arrival,score,correct:math.correct}))));
});

test('20 seeded routes · full marks and 15/20 both reach the finish with half-second boss reactions', t => {
  const outcomes=[];
  for (const miss of [[],[2,6,11,14,19]]) {
    const summary={right:20-miss.length,wins:0,seconds:[],arrival:[]};
    for (let i=0;i<20;i++) {
      const s=play('MATH-'+i,miss);
      assert.equal(s.math.correct,20-miss.length);
      assert.equal(s.math.answered,20);
      assert.equal(s.gatesPassed,20);
      assert.equal(s.state,'victory');
      assert.equal(s.bossesDefeated,1);
      assert.ok(s.elapsedTime<210);
      summary.wins++;
      summary.seconds.push(s.elapsedTime);
      summary.arrival.push(s.arrival);
    }
    outcomes.push(summary);
  }
  const stats=x=>({low:+Math.min(...x).toFixed(1),high:+Math.max(...x).toFixed(1),mean:+(x.reduce((a,b)=>a+b,0)/x.length).toFixed(1)});
  assert.ok(stats(outcomes[0].arrival).low > stats(outcomes[1].arrival).high);
  // 与上述 20 条路线逐种子对照。这里的结果只约束固定样本，不设最低答对数。
  const idle=Array.from({length:20},(_,i)=>play('MATH-'+i,[],false,true));
  for(const run of idle) assert.equal(run.state,'defeat');
  const lucky=play('星轨-TEST-2',[],false,true);
  assert.equal(lucky.state,'victory');
  assert.equal(lucky.math.stars,0);
  t.diagnostic(JSON.stringify({idle:idle.length,idleWins:idle.filter(r=>r.state==='victory').length,
    additionalSeed:lucky.seed,correct:lucky.math.correct,stars:lucky.math.stars,state:lucky.state}));
  t.diagnostic(JSON.stringify(outcomes.map(s=>({...s,seconds:stats(s.seconds),arrival:stats(s.arrival)}))));
});
