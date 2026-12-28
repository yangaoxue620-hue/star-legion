import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import {pathToFileURL} from 'node:url';
import assert from 'node:assert/strict';
import test from 'node:test';
import {createHash} from 'node:crypto';
import {root} from './browser-kit.mjs';
import {playMath} from './math-driver.mjs';
import {chooseLane} from './driver.mjs';
import {baseline,writeV502} from './v502-fixture.mjs';
import {GameSimulation} from '../src/simulation.js';
import {APP_VERSION} from '../src/version.js';

test('V5.0.2 original 17 PNG, 17 WebP, 3 MP3, art prompts and musical source remain byte identical',()=>{
  assert.equal(Object.keys(baseline.assets).length,39);
  for (const [name,digest] of Object.entries(baseline.assets)) {
    const file=path.join(root,name);
    assert.equal(createHash('sha256').update(fs.readFileSync(file)).digest('hex'),digest,name);
  }
  for (const name of ['audio','music','rng','mathQuestions','config','levelGenerator','inputControls','gates','mathGate','entities']) {
    const file='src/'+name+'.js';
    assert.equal(fs.readFileSync(path.join(root,file),'utf8').replaceAll('?v='+APP_VERSION,'?v=5.0.2'),baseline.files[file],file);
  }
});

test('Explicit identical seeds and steering in V5.0.2 and V5.1.1 match through victory, defeat and second endless boss',async t=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'legion-baseline-'));
  const result=[];
  try {
    writeV502(dir);
    const {GameSimulation:Old}=await import(pathToFileURL(path.join(dir,'src/simulation.js')).href);
    for(const mode of ['normal','endless','math'])for(const [seed,policy] of [['STAR-2026','active'],['EDU-2026','active'],['  星火-5  ','idle'],['STAR-2026','idle']]){
      const a=new Old({mode,seed}),b=new GameSimulation({mode,seed});
      assert.equal(JSON.stringify(b),JSON.stringify(a));
      a.start();b.start();
      let ticks=0;
      while(a.state==='playing'&&a.bossesDefeated<2&&ticks<29000) {
        if(policy==='active'){
          const direction=mode==='math'?playMath(a,[2,6,11,14,19]):chooseLane(a);
          a.setTargetLane(direction);b.setTargetLane(direction);
        }
        a.step();b.step();ticks++;
        assert.equal(a.state,b.state);assert.equal(a.stats.score,b.stats.score);
        assert.equal(a.player.x,b.player.x);assert.equal(a.player.hp,b.player.hp);
        if(ticks%120===0)assert.equal(JSON.stringify(b),JSON.stringify(a));
      }
      assert.ok(ticks<29000);assert.deepEqual(b.getSummary(),a.getSummary());
      result.push({mode,seed,policy,ticks,state:b.state,score:b.stats.score,bosses:b.bossesDefeated});
    }
    t.diagnostic(JSON.stringify(result));
  } finally {
    const resolved=fs.realpathSync(dir);
    assert.equal(path.dirname(resolved),fs.realpathSync(os.tmpdir()));
    assert.ok(path.basename(resolved).startsWith('legion-baseline-'));
    fs.rmSync(resolved,{recursive:true,force:true});
  }
});
