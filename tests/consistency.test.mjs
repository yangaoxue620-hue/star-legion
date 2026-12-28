import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {root,legacyFiles} from './browser-kit.mjs';
import {APP_VERSION} from '../src/version.js';
import {GameSimulation} from '../src/simulation.js';
import {getBiomeState} from '../src/biomes.js';
import {chooseLane} from './driver.mjs';

const file = f=>fs.readFileSync(path.join(root,f),'utf8');

test('V4 matches V3.2 in nine rule modules. V5 keeps the eight standalone modules and shared simulation methods',()=>{
  const old=legacyFiles(), v4=legacyFiles('4');
  for(const name of ['simulation','levelGenerator','config','rng','entities','mathGate','inputControls','audio','biomes']) {
    const f='src/'+name+'.js';
    assert.equal(v4[f].replaceAll('?v=4.0.0','?v=3.2.0'),old[f],f);
    const current = file(f).replaceAll('?v='+APP_VERSION,'?v=3.2.0');
    if (name!=='simulation') assert.equal(current,old[f],f);
    else {
      const methods = code => new Map([...code.matchAll(/^  ([a-zA-Z_]+)\([^)]*\) \{[\s\S]*?^  \}/gm)].map(m=>[m[1],m[0]]));
      const a=methods(old[f]), b=methods(current);
      assert.ok(a.size >= 27);
      assert.deepEqual([...a.keys()], [...b.keys()]);
      for (const [name,source] of a) {
        if (!['constructor','reset','_generateInitialTrack','start','setTargetX','getActiveLane','step','_updateGates','_damageBoss','getSummary'].includes(name))
          assert.equal(b.get(name),source,name);
      }
      // Changed methods have a second, runtime check against the real V4 in v4-parity.test.mjs.
    }
  }
});

test('Every local JS module, CSS, raster and responsive image URL is release-versioned',()=>{
  const html=file('index.html');
  const css=file('css/style.css');
  assert.equal(APP_VERSION,JSON.parse(file('package.json')).version);
  assert.ok(html.includes('data-app-version="'+APP_VERSION+'"'));
  assert.ok(css.includes('--app-version: "'+APP_VERSION+'"'));
  const scripts=fs.readdirSync(path.join(root,'src')).filter(s=>s.endsWith('.js'));
  const content=[html,css,...scripts.map(s=>file('src/'+s))].join('\n');
  const urls=Array.from(content.matchAll(/["'](\.\.?\/[\w./-]+\.(?:js|css|webp|mp3)(?:\?[^"']*)?)["']/g),m=>m[1]);
  assert.ok(urls.length>=40);
  for(const u of urls){
    assert.ok(u.endsWith('?v='+APP_VERSION),u);
    const rel=u.split('?')[0].replace(/^\.\.?\//,'');
    const f=rel.includes('/')?rel:'src/'+rel;
    assert.ok(fs.statSync(path.join(root,f)).size>0,f);
  }
  for(const name of fs.readdirSync(path.join(root,'assets')))assert.ok(urls.some(u=>u.includes('/'+name+'?v=')),name);
  assert.doesNotMatch(content,/https?:\/\/(?!www\.w3\.org\/2000\/svg)/);
});

test('Scene transitions stay continuous in normal and endless runs',()=>{
  for (const [mode,len] of [['normal',780],['endless',800]]){
    for (let i=1;i<=(mode==='normal'?2:5);i++){
      const z=i*len;
      assert.equal(getBiomeState(z-140,mode).blend,0);
      assert.equal(getBiomeState(z-70,mode).blend,.5);
      assert.ok(getBiomeState(z-1e-4,mode).blend>.999);
      assert.equal(getBiomeState(z-1e-4,mode).biomeId,getBiomeState(z,mode).biomeId);
    }
  }
});

test('Known route, end-of-step summary and score including the giant',()=>{
  const sim=new GameSimulation({seed:'STAR-2026',mode:'normal'});
  sim.start();
  for(let i=0;i<15000&&sim.state==='playing';i++){
    sim.setTargetLane(chooseLane(sim));sim.step(1/60);
  }
  assert.equal(sim.state,'victory');
  const s=sim.getSummary();
  assert.equal(s.score,Math.floor(sim.distance*.5)+s.enemiesDefeated*15+s.cratesBroken*25+s.bossesDefeated*1000);
  assert.equal(s.score,4776);
  assert.equal(s.finalArmy,2668);
  assert.equal(s.gatesPassed,36);
  assert.equal(s.bossesDefeated,1);
});

test('Double-click page has no external scripts, style sheets or image URLs',()=>{
  const html=file('星途军团-V5.1.1.html');
  assert.ok(html.includes('data-app-version="'+APP_VERSION+'"'));
  assert.ok(html.includes('const APP_VERSION = \''+APP_VERSION+'\''));
  assert.doesNotMatch(html,/\b(?:src|href|srcset)\s*=\s*["'](?!#|data:)|url\(["']?\.\.?\//);
  assert.ok((html.match(/data:image\/webp;base64,/g)||[]).length>=17);
});
