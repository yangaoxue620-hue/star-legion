// 检查学段菜单、设置入口和读秒时上下按钮的触控可达性。
import assert from 'node:assert/strict';
import {withBrowser,sleep} from './browser-kit.mjs';
import {controls,hash,fileURL,offline,shot,log,html,version} from './acceptance-kit.mjs';
const r={date:new Date().toISOString(),sha256:hash(html),checks:[],pass:false};
await withBrowser(async({cdp:c})=>{
  await c.send('Network.emulateNetworkConditions',offline);
  r.browser=(await c.send('Browser.getVersion')).product;
  await c.viewport(390,844,1,true);
  await c.navigate(fileURL(html));
  assert.deepEqual(await c.eval('__GAME__.getVersionInfo()'),version);
  for (const [w,h,top=0,bottom=0] of [[390,844],[320,568],[568,320],[844,390],[1366,768],[360,640],[375,667],[412,915,49,34],[430,932,59,34],[768,1024],[820,820],[640,360],[667,375],[896,414],[960,540],[1024,768],[1280,720],[1920,1080],[2560,1440]]) {
    const touch=w<1000, {click,select,start,state}=controls(c,touch);
    const key=w+'x'+h, take=[390,320,568,844,1366].includes(w);
    const item={key,top,bottom,touch,checks:{}};
    r.checks.push(item);
    await c.viewport(w,h,1,touch);
    await c.eval(`document.documentElement.style.setProperty('--safe-t','${top}px');document.documentElement.style.setProperty('--safe-b','${bottom}px');window.dispatchEvent(new Event('resize'))`);
    await sleep(135);
    async function check(label,ids) {
      const m=await c.eval(`(()=>{
        const e=id=>document.getElementById(id), b=id=>e(id).getBoundingClientRect();
        const errors=[],rects={};
        for(const id of ${JSON.stringify(ids.split(' '))}){
          const n=e(id),p=b(id);
          rects[id]=[p.left,p.top,p.width,p.height].map(Math.round);
          if(!p.width||!p.height||p.top<${top}-1||p.left<-.5||p.bottom>innerHeight-${bottom}+1||p.right>innerWidth+.5) errors.push(id+' bounds');
          if(n.matches('button')&&!n.contains(document.elementFromPoint(p.left+p.width/2,p.top+p.height/2)))errors.push(id+' unreachable');
          if(id!=='resume-count' && (n.scrollWidth>n.clientWidth+1 || (id!=='btn-start' && n.scrollHeight>n.clientHeight+2))) errors.push(id+' overflow '+[n.scrollWidth-n.clientWidth,n.scrollHeight-n.clientHeight]);
          if(['btn-grade-switch','settings-grade'].includes(id)&&Math.min(p.height,p.width)<43.5) errors.push(id+' touch target');
        }
        // 开始按钮的斜向闪光和数字徽章的装饰翅膀有意延伸，另检查实际文字。
        for (const id of ['btn-start','resume-count']) if(rects[id]) {
          for(const label of e(id).querySelectorAll('span,small,strong')) {
            const p=label.getBoundingClientRect();
            if(!p.width)continue;
            const frame=id==='btn-start'?b(id):{left:0,top:b('math-hud').bottom,right:innerWidth,bottom:b('touch-hint').top};
            if(p.left<frame.left-1 || p.right>frame.right+1 || p.top<frame.top-1 || p.bottom>frame.bottom+1)errors.push(id+' text bounds');
          }
        }
        if(rects['resume-count'] && (b('math-hud').bottom>b('resume-count').top || b('resume-count').bottom>b('touch-hint').top))errors.push('countdown overlap');
        return {errors,rects};
      })()`);
      item.checks[label]=m;
      if(m.errors.length)console.log(key,label,m.errors,JSON.stringify(m.rects));
      if(take)await shot(c,'fix-'+key+'-'+label,35);
    }
    await select('primary');
    await check('home','mode-math btn-start btn-grade-switch');
    await click('btn-settings',440);
    await check('settings','settings-grade btn-close');
    await click('settings-grade',300);
    assert.equal(await c.eval('document.getElementById("grade-dialog").open'),true);
    await check('picker','grade-primary grade-junior grade-senior grade-college grade-classic grade-cancel');
    await click('grade-college');
    await start();
    await click('btn-pause',420);await state('paused');
    await check('paused','btn-resume btn-restart-pause btn-back-menu');
    await click('btn-resume');await state('countdown');
    await check('count','resume-count btn-pause btn-restart-top answer-left answer-right btn-lane-left btn-lane-right resume-lane');
    await click('btn-pause',425);await state('paused');
    await click('btn-back-menu');await state('ready');
    log('mobile-layout',r); console.log(key,'checked');
  }
  r.errors=r.checks.flatMap(o=>Object.entries(o.checks).flatMap(([name,x])=>x.errors.map(error=>[o.key,name,error])));
  r.browserErrors=c.errors;
  r.pass=r.errors.length===0;log('mobile-layout',r);assert.deepEqual(r.errors,[]);
},{serve:false});
