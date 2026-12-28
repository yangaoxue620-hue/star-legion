/**
 * V5 Canvas 2D 渲染入口，所有展示只读 GameSimulation。
 * 远景是独立的静态图层。运动的桥面、角色和特效共享下方的投影公式。
 */
import { GAME_CONFIG } from './config.js?v=5.1.1';
import { getBiomeState } from './biomes.js?v=5.1.1';
import { World } from './textures.js?v=5.1.1';
import { Actors } from './sprites.js?v=5.1.1';
import { Gates } from './gates.js?v=5.1.1';
import { Effects } from './effects.js?v=5.1.1';

const CAMERA = 36;
const MAX_Z = GAME_CONFIG.ROAD.VISIBLE_DEPTH;

export class GameRenderer {
  constructor(canvas) {
    this.canvas=canvas;
    this.ctx=canvas.getContext('2d');
    this.options={quality:'auto', shake:true, motion:false};
    this.frameCount=0;
    this.late=0;
    this.autoRatio=1.6;
  }

  prepare() {
    this.world=new World();
    this.actors=new Actors();
    this.gates=new Gates();
    this.fx=new Effects();
  }

  reset() {
    this.fx.reset();
    this.frameCount=this.late=0;
  }

  notify(name,payload,sim) {this.fx.notify(name,payload,sim);}

  setPreferences(options) {
    if(this.options.quality!==options.quality)this.autoRatio=1.6;
    this.options={...options};
  }

  resize(width,height) {
    this.width=Math.max(1,width);
    this.height=Math.max(1,height);
    const {quality}=this.options;
    const dpr=window.devicePixelRatio||1;
    const cap=quality==='high'?2:quality==='lite'?1:this.autoRatio;
    const budget=quality==='high'?2400000:quality==='lite'?530000:920000;
    this.dpr=Math.min(dpr,cap,Math.sqrt(budget/(this.width*this.height)));
    const rw=Math.max(1,Math.round(this.width*this.dpr)),rh=Math.max(1,Math.round(this.height*this.dpr));
    this.sx=rw/this.width;
    this.sy=rh/this.height;
    if(this.canvas.width!==rw)this.canvas.width=rw;
    if(this.canvas.height!==rh)this.canvas.height=rh;
    this.ctx.setTransform(this.sx,0,0,this.sy,0,0);
    this.ctx.screenRatio=this.sy;
    this.ctx.imageSmoothingQuality='low';
    this.center=this.width*.5;
    this.unit=Math.min(this.width,this.height*.766);
    this.half=this.unit*.441;
    this.horizon=this.height*.288;
    // iOS 底部手势区域和不同大小的按钮都要留出空间。
    const controls=getComputedStyle(document.getElementById('touch-hint'));
    const button=getComputedStyle(document.getElementById('btn-lane-left'));
    const bottom=(parseFloat(controls.bottom)||10)+Math.max(42,parseFloat(button.height)||0);
    const shortWide=height<=580 && width>=height;
    this.squadFloor=shortWide ? .903*height : Math.min(.906*height,height-bottom-10);
    this.nearY=Math.min(height*.757,this.squadFloor-height*.149);
    this.topInset=parseFloat(getComputedStyle(document.getElementById('hud-top')).top)||0;
    this.world?.resize(this);
  }

  // 连续采样后再调整，避免一次加载或切换窗口就让画面精度改变。
  watchFrame(ms) {
    if(this.options.quality!=='auto'||ms<=0||ms>130)return;
    this.frameCount++;
    if(ms>24)this.late++;
    if(this.frameCount>=90){
      if(this.late>24&&this.dpr>.91){
        this.autoRatio=Math.max(.9,this.dpr-.22);
        this.resize(this.width,this.height);
      }
      this.frameCount=0;
      this.late=0;
    }
  }

  factor(y) { return (y-this.horizon)/(this.nearY-this.horizon); }
  depth(y) { return CAMERA/this.factor(y)-CAMERA; }

  project(x,z,lift=0) {
    const scale=CAMERA/(CAMERA+Math.max(-18,z));
    const groundY=this.horizon+(this.nearY-this.horizon)*scale;
    return {x:this.center+x*this.half*scale,y:groundY-lift*this.unit*.067*scale,groundY,scale};
  }

  render(sim) {
    const c=this.ctx;
    const biome=getBiomeState(sim.distance,sim.mode);
    c.clearRect(0,0,this.width,this.height);
    c.save();
    if(this.options.shake&&sim.screenShake>.05) {
      const s=sim.screenShake*5.5;
      c.translate(Math.round(Math.sin(sim.time*68)*s*this.sx)/this.sx,Math.round(Math.cos(sim.time*54)*s*this.sy*.58)/this.sy);
    }
    this.world.draw(this,sim,biome);
    this.fx.warning(this,sim);
    this.fx.shotsLayer(this,sim);

    const entities=[];
    this.nearestZ=Infinity;
    const collect = (list, minZ, maxZ) => {
      for(const item of list) {
        const z=item.z-sim.distance;
        if(z<minZ||z>maxZ||item.hit||item.broken||item.pairLocked||item.alive===false)continue;
        entities.push(item);
      }
    };
    collect(sim.enemies,-3,MAX_Z);
    collect(sim.obstacles,-2.5,MAX_Z);
    collect(sim.crates,-2.5,MAX_Z);
    if (sim.math) {
      const question=sim.math.activeAt(sim.time);
      if (question) collect(sim.gates.filter(g=>g.pairId===question.number),0,MAX_Z);
    } else collect(sim.gates,0,MAX_Z);
    if(sim.boss?.alive && sim.boss.z-sim.distance<=MAX_Z)entities.push(sim.boss);
    entities.sort((a,b)=>b.z-a.z);
    for(const entity of entities) {
      const z=entity.z-sim.distance;
      switch(entity.kind) {
        case 'gate':
          this.nearestZ=z;
          this.gates.draw(this,entity,z,sim.time);
          break;
        case 'enemy':this.actors.drawEnemy(this,entity,z,sim);break;
        case 'boss':this.actors.drawBoss(this,entity,z,sim,sim.time-this.fx.bossTime);break;
        default:this.actors.drawCargo(this,entity,z,sim);
      }
    }
    // 怪物拥挤时重新显示被遮挡的门牌，依然保留阵前的怪物。
    for (const gate of entities) {
      if (gate.kind!=='gate') continue;
      if (entities.some(e=>e.kind==='enemy' && e.lane===gate.lane && e.z<gate.z && gate.z-e.z<14)) {
        this.gates.draw(this,gate,gate.z-sim.distance,sim.time,true);
      }
    }
    this.actors.drawHero(this,sim);
    this.actors.drawSquad(this,sim);
    if(!this.options.motion) this.world.weather(this,sim,biome.blend>.5?biome.nextIndex:biome.curIndex);
    this.fx.bursts(this,sim);
    this.fx.notices(this,sim,biome);
    this.fx.warningLabel(this,sim);
    c.restore();
  }
}
