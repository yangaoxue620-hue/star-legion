// 真实 Chrome 布局采样。各学段通过按钮进入，门间用原始固定步长推进，实际计时测试另见 real-time.mjs。
import assert from 'node:assert/strict';
import {withBrowser,sleep} from './browser-kit.mjs';
import {html,hash,offline,fileURL,log,shot,controls} from './acceptance-kit.mjs';
import {playMath} from './math-driver.mjs';
import {COURSES} from '../src/courseBank.js';

const sizes=[
  [320,568],[360,640],[375,667,2],[390,844,2,47,34],[412,915,2],[430,932,2,59,34],
  [768,1024],[820,820],[568,320],[640,360],[667,375],[844,390,2],[896,414],[960,540],
  [1024,768],[1280,720],[1366,768],[1920,1080],[2560,1440],
];
const summary={start:new Date().toISOString(),sha256:hash(html),records:[],errors:[],total:0,pass:false};
function measure(ids,top,bottom,question,grade) {
  const e=id=>document.getElementById(id);
  const rect=id=>e(id).getBoundingClientRect();
  const errors=[];
  for(const id of ids) {
    const node=e(id),box=rect(id);
    if(!box.width||!box.height)errors.push(id+' hidden');
    if(node.scrollWidth>node.clientWidth+1)errors.push(id+' horizontal overflow '+(node.scrollWidth-node.clientWidth));
    if(box.top<top-1||box.bottom>innerHeight-bottom+1||box.left<-.5||box.right>innerWidth+.5)errors.push(id+' beyond safe area');
    if(node.matches('button')&&!node.contains(document.elementFromPoint(box.x+box.width/2,box.y+box.height/2))) errors.push(id+' not reachable');
    if((id==='btn-grade-switch'||id.startsWith('grade-')||id.startsWith('answer-'))&&node.matches('button')&&(box.width<43.5||box.height<43.5))errors.push(id+' too small');
  }
  if(document.documentElement.scrollWidth>innerWidth+1||document.documentElement.scrollHeight>innerHeight+1)errors.push('page overflow');
  const result={errors};
  if(question) {
    const hud=rect('math-hud'), eq=rect('math-expression'), left=rect('answer-left'),right=rect('answer-right');
    const s=__GAME__.sim,q=s.math.activeAt(s.time);
    const text=e('math-expression').innerText;
    const size=parseFloat(getComputedStyle(e('math-expression')).fontSize);
    if (!q||q.number!==question||!text.includes(q.text)||s.math.grade!==grade)errors.push('unexpected card '+text);
    if (left.right+1>eq.left||eq.right+1>right.left||hud.left>left.left||right.right>hud.right)errors.push('question collision');
    if (rect('hud-mode-tag').bottom>hud.top)errors.push('HUD collision');
    if (size<14)errors.push('font below 14px '+size+' '+text);
    if (hud.bottom>innerHeight*.412)errors.push('question too low '+hud.bottom);
    if (q&&!q.options.every((n,i)=>n===Number(document.querySelectorAll('.answer b')[i].innerText)))errors.push('choice mismatch');
    if (q&&!q.options.every((n,i)=>s.gates.some(g=>g.pairId===q.number&&g.lane===i&&g.value===n)))errors.push('gate mismatch');
    Object.assign(result,{size,lowerEdge:hud.bottom,text,answerWidth:left.width,answerHeight:left.height});
  }
  return result;
}
function toQuestion(n,drive) {
  const s=__GAME__.sim;
  const goal=n>20?Infinity:s.math.questions[n-1].z-26;
  for(let k=0;k<18000&&s.state==='playing'&&s.distance<goal;k++){
    s.setTargetLane(drive(s,[2,9,17]));s.step();
  }
  return new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve(true))));
}
const quick=process.argv.includes('--quick');
await withBrowser(async({cdp:c})=>{
  await c.send('Network.emulateNetworkConditions',offline);
  await c.viewport(1280,720);
  await c.navigate(fileURL(html));
  summary.browser=(await c.send('Browser.getVersion')).product;
  await c.eval('document.documentElement.classList.add("reduced")');
  for (const [w,h,dpr=1,top=0,bottom=0] of quick?sizes.filter(([w])=>[320,568,390,1366].includes(w)):sizes) {
    const key=w+'x'+h,phone=w<1000;
    const record={key,dpr,top,bottom,questions:0,smallestFont:100,lowestEdge:0,minButton:100,grades:{}};
    summary.records.push(record);
    await c.viewport(w,h,dpr,phone);
    await c.eval(`document.documentElement.style.setProperty('--safe-t','${top}px');document.documentElement.style.setProperty('--safe-b','${bottom}px');window.dispatchEvent(new Event('resize'))`);
    await sleep(140);
    const {click,type,start,state}=controls(c,phone);
    const check=async(ids,question=0,grade='')=>{
      const r=await c.eval('('+measure.toString()+')('+[JSON.stringify(ids),top,bottom,question,JSON.stringify(grade)].join(',')+')');
      for(const msg of r.errors) {
        summary.errors.push([key,grade,question,msg]);
        if(summary.errors.length<30) console.log('LAYOUT',key,grade,question,msg);
      }
      return r;
    };
    await check(['input-seed','btn-random-seed','mode-math','mode-normal','mode-endless','btn-start','btn-settings','btn-how']);
    for(const grade of Object.keys(COURSES)) {
      await type('LAYOUT-2026');
      await click('mode-math',60);
      await check(['grade-primary','grade-junior','grade-senior','grade-college','grade-classic','grade-cancel'],0,grade);
      if(grade==='primary' && [320,568,390,844,1366].includes(w)) await shot(c,'layout-'+key+'-select',80);
      await click('grade-'+grade,65);
      await check(['btn-grade-switch','btn-start','mode-math','input-seed'],0,grade);
      await start();
      const readings=[];
      for(let n=1;n<=20;n++){
        if (n>1) await c.eval(`(${toQuestion.toString()})(${n},${playMath.toString()})`);
        const q=await check(['hud-mode-tag','math-hud','answer-left','answer-right','math-expression','math-index','math-prize','btn-pause','btn-lane-left','btn-lane-right'],n,grade);
        record.smallestFont=Math.min(record.smallestFont,q.size);
        record.lowestEdge=Math.max(record.lowestEdge,q.lowerEdge);
        record.minButton=Math.min(record.minButton,q.answerWidth,q.answerHeight);
        readings.push([n,q.size,q.lowerEdge]);
        record.questions++;summary.total++;
        if ([320,568,390,844,1366].includes(w)&&((grade==='college'&&[10,20].includes(n))||(grade==='senior'&&n===15))) await shot(c,'layout-'+key+'-'+grade+'-'+n,40);
      }
      record.grades[grade]=readings;
      await c.eval(`(${toQuestion.toString()})(21,${playMath.toString()})`);
      await state('victory');
      await c.eval('document.getElementById("overlay-result").scrollTop=10000');
      await sleep(70);
      await check(['btn-replay-same','btn-replay-new','btn-result-menu'],0,grade);
      await click('btn-result-menu',70);
      await state('ready');
    }
    log(quick?'layout-quick':'layout',summary);
    console.log(key,record.questions,'min px',record.smallestFont,'max bottom',record.lowestEdge,'min answer',record.minButton,'cumulative issues',summary.errors.length);
  }
  assert.equal(await c.eval('navigator.onLine'),false);
  summary.pass=summary.errors.length===0;summary.browserErrors=c.errors;log(quick?'layout-quick':'layout',summary);
  assert.deepEqual(summary.errors,[]);
},{serve:false});
