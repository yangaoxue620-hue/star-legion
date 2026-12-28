// 五条路线的多种子验收。每次运行对每个题号都检验新样本和同种子重开。
import {makeQuestions,checkQuestion,COURSES} from '../src/courseBank.js';
import {solvePrinted} from './reference.mjs';
import {log} from './acceptance-kit.mjs';
import {APP_VERSION} from '../src/version.js';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
const count=Number(process.argv[2]??20000);
assert.ok(Number.isSafeInteger(count)&&count>=100&&count<=200000);
const summary={version:APP_VERSION,started:new Date().toISOString(),node:process.version,seedsPerGrade:count,grades:{},total:0,pass:false};
const begin=Date.now();
for (const grade of Object.keys(COURSES)) {
  const cache=new Map(), checksum=createHash('sha256');
  const stats=summary.grades[grade]={questions:0,byTier:[0,0,0,0],byPosition:Array(20).fill(0),
    left:0,bigger:0,lowest:100,highest:-100,longestRun:0,sample:null};
  for (let i=0;i<count;i++) {
    const seed='EDU-CHECK-'+i.toString(36).toUpperCase();
    const list=makeQuestions(seed,grade);
    const json=JSON.stringify(list);checksum.update(json);
    assert.equal(json,JSON.stringify(makeQuestions(seed,grade)),seed);
    assert.equal(list.length,20);assert.equal(new Set(list.map(q=>q.text)).size,20);
    assert.ok(Object.isFrozen(list));
    let previous=-1,run=0;
    for (let pos=0;pos<list.length;pos++){
      const q=list[pos],type=q.problem.type;
      assert.equal(q.number,pos+1);
      assert.equal(q.tier,Math.ceil(q.number/5));
      assert.equal(q.grade??'classic',grade);
      assert.ok(Object.isFrozen(q)&&Object.isFrozen(q.options)&&Object.isFrozen(q.problem));
      assert.ok(checkQuestion(q));
      const k=type+'|'+q.text;
      if (!cache.has(k)) cache.set(k,solvePrinted(type,q.text));
      const independent=cache.get(k);
      assert.equal(q.answer,independent,q.text);
      assert.equal(q.options.filter(n=>n===independent).length,1);
      assert.equal(q.options.length,2);
      const lane=q.options.indexOf(independent);
      run=lane===previous?run+1:1;
      previous=lane;
      assert.ok(run<=3);
      stats.longestRun=Math.max(stats.longestRun,run);
      stats.byTier[q.tier-1]++;stats.byPosition[pos]++;
      stats.left+=Number(lane===0);stats.bigger+=Number(independent>q.options[1-lane]);
      stats.lowest=Math.min(stats.lowest,independent);stats.highest=Math.max(stats.highest,independent);
      stats.questions++;summary.total++;
    }
    if(!i)stats.sample=[list[0],list[4],list[5],list[10],list[15],list[19]];
  }
  assert.deepEqual(stats.byTier,Array(4).fill(count*5));
  assert.deepEqual(stats.byPosition,Array(20).fill(count));
  const left=stats.left/stats.questions;
  assert.ok(left>.45&&left<.55);
  stats.distinctPrompts=cache.size;stats.reproducibilityDigest=checksum.digest('hex');
  console.log(grade,count,stats.questions,stats.distinctPrompts,stats.byTier,'left',left.toFixed(4),'maxRun',stats.longestRun);
  log('questions',summary);
}
summary.pass=true;summary.elapsedMs=Date.now()-begin;log('questions',summary);
console.log('PASS',summary.total,'questions, each generated twice,',summary.elapsedMs,'ms');
