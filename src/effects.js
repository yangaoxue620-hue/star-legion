// 独立的美术反馈。仿真通知只产生短寿命效果，绝不在这里结算伤害或奖励。
import { art, clamp, glow, label, noise, oval, path, roundBox, sparkle, sprite, surface, TAU, vertical } from './paint.js?v=5.1.1';
import { getGateSentiment } from './mathGate.js?v=5.1.1';

function comet(color,hot) {
  const light=glow(color);
  return surface(64,114,c=>{
    const trail=vertical(c,28,110,[[0,hot],[.28,color+'ce'],[1,color+'00']]);
    path(c,[20,27,44,27,32,113],trail);
    c.drawImage(light,0,0,64,64);
    oval(c,32,30,13,16,hot,color,3);
    oval(c,32,28,8,12,'white');
    path(c,[28,38,36,38,32,77],'#ffffffbc');
  });
}
const rewardColors={
  recruit:'#55ffc2',buff_shield:'#47ddff',buff_rapid:'#ffe44a',buff_nova:'#f151ff',heal:'#ff3681',
};
const blastColors={
  gate_negative:'#ff495a',gate_positive:'#55ffc2',gate_upgrade:'#ffe44a',shield_break:'#47ddff',
  crate_break:'#ffcf38',boss_phase2:'#ff3681',boss_start:'#f151ff',shield_block:'#76eaff',
  enemy_kill:'#ffe078',boss_defeated:'#ffde47',hero_hit:'#ff3655',boss_blast:'#ff3d55'
};
export class Effects {
  constructor() {
    this.shots=[comet('#09deff','#89fbff'),comet('#0af495','#aaffc4'),comet('#ffc022','#fff667'),comet('#d353ff','#ffbafb')];
    this.wings=sprite(art('tokens'),1024,512,764,260,258,238,100);
    this.glows={};
    for(const color of new Set(Object.values(blastColors))) this.glows[color]=glow(color);
    this.reset();
  }
  reset() {
    this.rings=[];
    this.loot=[];
    this.bestTier=1;
    this.riseTime=-100;
    this.bossTime=-100;
    this.areaTime=-100;
    this.lastBiome='canyon';
    this.areaName='';
  }

  notify(name,payload,sim) {
    const {enemy,crate,boss,gate,lane}=payload;
    if(name==='boss_start') this.bossTime=sim.time;
    let color=blastColors[name];
    if (!color || name==='shield_break' || (name==='gate_upgrade'&&!payload.flippedPositive)) return;
    let item=enemy||crate||gate||boss;
    let x=item?.x??sim.player.x, z=item?.z??sim.distance;
    if(name==='crate_break') {
      color=rewardColors[crate.type]||color;
      if(this.loot.length===4)this.loot.shift();
      this.loot.push({x,z,start:sim.time,color});
    }
    if(name==='gate_positive') {
      color=({multiply:'#47ddff',special:'#f151ff'})[getGateSentiment(gate)]||color;
    }
    if(name==='boss_blast') x=lane===0?-.5:.5;
    const follows=['gate_positive','gate_negative','shield_block','hero_hit','boss_blast'].includes(name);
    this.rings.push({name,x,z,start:sim.time,color,follows,life:enemy?.34:.65});
    if (this.rings.length>18) this.rings.shift();
  }

  shotsLayer(view,sim) {
    const {ctx:c,unit}=view;
    const boost=sim.buffs.POWER_SHOT>0;
    const rapid=sim.buffs.RAPID_FIRE>0;
    for(const s of sim.projectiles){
      const z=s.z-sim.distance;
      if (z<0||z>105) continue;
      // 大齐射中保留中心和两翼的光束，模拟层仍检测每一个弹体。
      if (!s.isHero && sim.player.army>=80 && Math.abs(s.vx)>.01 && Math.abs(s.vx)<.1) continue;
      const p=view.project(s.x,z);
      const size=Math.max(2.5,unit*p.scale*(s.isHero?.083:.055));
      const img=this.shots[s.nova?3:boost?2:s.isHero?0:s.tier>1?2:1];
      const y=p.y-unit*.069*p.scale;
      const len=size*(s.isHero?1.78:1.54)*(rapid?1.16:1);
      c.globalAlpha=s.isHero?.99:.81;
      c.drawImage(img,p.x-size*.5,y-len*.28,size,len);
    }
    c.globalAlpha=1;
  }

  warning(view,sim) {
    const t=sim.boss?.telegraph;
    if(!t)return;
    const {ctx:c,unit,height:h}=view;
    const sign=t.lane===0?-1:1;
    const far=view.project(0,34), near=view.project(0,view.depth(h));
    const a=view.project(sign,34), b=view.project(sign,view.depth(h));
    const beat=.5+.5*Math.sin(sim.time*18);
    const fill=vertical(c,far.y,h,[[0,'#ff103393'],[.55,'#fa15378a'],[1,'#d30030c1']]);
    path(c,[far.x,far.y,a.x,a.y,b.x,b.y,near.x,near.y],fill,'#ff2546',3);
    c.globalAlpha=.38+.35*beat;
    for(let k=0;k<9;k++){
      const z0=30-k*4-((sim.time*13)%4),z1=z0-2.5;
      const p=view.project(0,z0), q=view.project(sign*.96,z1);
      const r=view.project(sign*.96,z1-.88),s=view.project(0,z0-.88);
      path(c,[p.x,p.y,q.x,q.y,r.x,r.y,s.x,s.y],'#ffae8f');
    }
    c.globalAlpha=1;
  }

  // 最后一层绘制方向和时间，避免被队长、护盾或粒子盖住。
  warningLabel(view,sim) {
    const t=sim.boss?.telegraph;
    if(!t)return;
    const {ctx:c,unit,height:h}=view;
    const sign=t.lane===0?-1:1;
    const pos=view.project(sign*.5,11);
    const w=Math.min(unit*.326,166);
    const y=h*.58, height=clamp(w*.235,22,35);
    roundBox(c,pos.x-w*.5,y-height*.5,w,height,height*.44,'#cf092a','#fff4be',2);
    const remain=(Math.ceil(Math.max(0,t.timer)*10)/10).toFixed(1);
    label(c,(t.lane===0?'右移避开 ›  ':'‹ 左移避开  ')+remain+'s',pos.x,y,height*.53,'#fff',null,0,w*.9);
  }

  bursts(view,sim) {
    const {ctx:c,unit}=view;
    const reduced=view.options.motion;
    for(let i=this.rings.length-1;i>=0;i--){
      const r=this.rings[i], u=clamp((sim.time-r.start)/r.life);
      if(u>=1) {this.rings.splice(i,1);continue;}
      const p=view.project(r.x,r.follows?0:r.z-sim.distance);
      const major=r.name.startsWith('boss');
      const large=major||r.name.startsWith('gate');
      const s=unit*p.scale;
      const radius=(large?.31:.17)*s*(.12+1-(1-u)**3);
      const y=p.y-(r.follows?0:s*.071);
      c.globalAlpha=(1-u)**1.5;
      const ground=r.follows||r.name==='boss_start';
      oval(c,p.x,y,radius,radius*(ground?.31:.74),null,r.color,1+radius*.085*(1-u));
      if (!reduced) {
        c.drawImage(this.glows[r.color],p.x-radius,y-radius,radius*2,radius*2);
        for(let j=0;j<(large?11:5);j++){
          const a=j*2.4+u*.7;
          const x=p.x+radius*Math.cos(a);
          const y2=y+radius*Math.sin(a)*(ground?.46:.82)-u*s*.21;
          sparkle(c,x,y2,Math.max(2,s*.033*(1-u)),j%2?r.color:'#fff');
        }
      }
    }
    c.globalAlpha=1;
    if(reduced){this.loot.length=0;return;}
    // 补给星光沿弧线飞入背包，箱子破裂的位置与奖励落点一眼可见。
    for(let i=this.loot.length-1;i>=0;i--) {
      const item=this.loot[i], u=(sim.time-item.start)/.49;
      if(u>=1){this.loot.splice(i,1);continue;}
      const from=view.project(item.x,item.z-sim.distance,.8);
      const to=view.project(sim.player.x,0,1.05);
      for(let j=3;j>=0;j--){
        const f=clamp(u-j*.048);
        const x=from.x+(to.x-from.x)*f + Math.sin(f*Math.PI)*unit*(item.x<0?-.11:.11);
        const y=from.y+(to.y-from.y)*f - Math.sin(f*Math.PI)*unit*.16;
        const radius=unit*(.064-j*.013);
        c.globalAlpha=(1-j*.19)*clamp(5-5*u);
        c.drawImage(this.glows[item.color],x-radius,y-radius,radius*2,radius*2);
        sparkle(c,x,y,radius*.61,j===0?'#fff':item.color);
      }
    }
    c.globalAlpha=1;
    const step=sim.particles.length>80?3:2;
    for(let i=0;i<sim.particles.length;i+=step) {
      const fx=sim.particles[i];
      const z=fx.z-sim.distance;
      if(z<-6||z>109)continue;
      const p=view.project(fx.x,z,fx.y);
      const radius=p.scale*fx.size*clamp(fx.life*4);
      if(radius<.65)continue;
      c.globalAlpha=clamp(fx.life*3);
      if(i%3===0)sparkle(c,p.x,p.y,radius*1.48,fx.color);
      else oval(c,p.x,p.y,radius*.81,radius*.78,fx.color,'#ffffffcd',.85);
    }
    c.globalAlpha=1;
  }

  notices(view,sim,biome) {
    const {width:w,height:h,ctx:c,unit}=view;
    if(this.lastBiome!==biome.biomeId) {
      this.lastBiome=biome.biomeId;
      this.areaTime=sim.time;
      this.areaName=biome.displayBiome.name;
    }
    const tier=sim.player.army>=80?3:sim.player.army>=25?2:1;
    if(tier>this.bestTier){
      this.bestTier=tier;
      this.riseTime=sim.time;
    }
    const banner=sim.phaseBanner;
    const areaAge=sim.time-this.areaTime;
    const bossAge=sim.time-this.bossTime;
    const phase=3.1-banner.timer;
    const tierAge=sim.time-this.riseTime;
    const isBoss=sim.boss?.alive && sim.boss.active;
    if(!isBoss && !sim.math && (areaAge<2.08 || tierAge<1.6 || phase<2.08)) {
      const area=areaAge<2.08;
      const tierUp=!area && tierAge<1.6;
      const text=area?this.areaName:tierUp?'军团升级 · '+(this.bestTier===2?'25':'80')+'+':banner.text;
      const elapsed=area?areaAge:tierUp?tierAge:phase;
      const duration=tierUp?1.6:2.08;
      const size=clamp(unit*.039,13,23);
      const width=Math.min(unit*.76,size*(text.length+3.35));
      const x=w*.5, y=Math.min(h*.289,Math.max(h*.216,view.topInset+h*.146+size));
      const k=clamp(Math.min(elapsed*5,(duration-elapsed)*3.4));
      c.save();
      c.globalAlpha=k;
      c.translate(x,y);
      if(!view.options.motion){
        const pop=1-.18*(1-k)+.055*Math.sin(clamp(elapsed*2.6)*Math.PI);
        c.scale(pop,pop);
      }
      const h2=size*.97;
      const tint=tierUp?'#733112':'#113284';
      const bg=vertical(c,-h2,h2,[[0,tierUp?'#ffae35':'#1385ed'],[.5,tierUp?'#ee6723':'#1551ac'],[1,tint]]);
      roundBox(c,-width*.5,-h2+2,width,2*h2,h2,tint,tint,2);
      roundBox(c,-width*.5,-h2,width,2*h2,h2,bg,tierUp?'#ffeb8b':'#96eaff',1.8);
      roundBox(c,-width*.5+h2*.53,-h2*.85,width-h2*1.06,h2*.56,h2*.35,'#ffffff1f');
      const icon=2.08*size;
      c.drawImage(this.wings,-width*.5-.12*size,-icon*.49,icon,icon*.94);
      label(c,text,size*.83,0,size,'#fffbe6',tint,.16,width-2.7*size);
      c.restore();
    }
    if(isBoss && (bossAge<.9||sim.boss.enrageAnim>.05) && !sim.boss.telegraph) {
      const size=clamp(unit*.057,20,35);
      const y=h*.276;
      label(c,sim.boss.phase===2?'能量过载':'巨像降临',w*.5,y,size,'#ffe58b','#700f4a',.21);
      if(!view.options.motion) {
        c.globalAlpha=.63*Math.max(clamp(1-bossAge/.9),sim.boss.enrageAnim);
        for(let j=0;j<28;j++){
          const a=j*TAU/28;
          const x=w*.5+Math.cos(a)*h*.73, py=h*.46+Math.sin(a)*h*.73;
          const len=h*(.25+.19*noise(j));
          path(c,[x-6,py,x+6,py,w*.5+Math.cos(a)*len,h*.46+Math.sin(a)*len],'#ff479d');
        }
        c.globalAlpha=1;
      }
    }

    // 同时发生的得分、减员、反转等信息分行，限制在安全区域，不覆盖光幕数字。
    const occupied=[], seen=new Set();
    for(let i=sim.floatingTexts.length-1;i>=0&&occupied.length<3;i--) {
      const ft=sim.floatingTexts[i], age=ft.maxLife-ft.life;
      if(seen.has(ft.text))continue;
      seen.add(ft.text);
      const size=clamp(unit*.041*ft.scale,13,27)*(1+.09*Math.sin(Math.min(1,age*4)*Math.PI));
      const positive=ft.text.match(/^\+(\d+) \(\+\1\)$/);
      const str=positive?'+'+positive[1]+' 兵':ft.text;
      const span=Math.min(size*(.68*str.length+1.2),unit*.67);
      const p=view.project(ft.x,0);
      const x=clamp(p.x,span/2+7,w-span/2-7);
      let y=h*(isBoss?.536:.603)-ft.yOffset*.56;
      if(!isBoss&&view.nearestZ<20)y=Math.min(y,view.project(0,view.nearestZ).y-h*.229);
      if(isBoss && sim.boss?.telegraph) y=h*.272 - ft.yOffset*.23;
      for(const prev of occupied) if(Math.abs(y-prev)<size*1.3)y=prev-size*1.4;
      occupied.push(y);
      c.globalAlpha=clamp(ft.life*4);
      label(c,str,x,y,size,ft.color,'#102151',.23,span);
    }
    c.globalAlpha=1;
  }
}
