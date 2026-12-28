/**
 * 从透明图集提取带锚点的角色帧。帧切换、悬浮、落地阴影和能量环都用仿真时间，
 * 暂停后视图保持静止。这里只读取真实兵力，不向仿真写入任何状态。
 */
import { art, clamp, glow, mipmap, oval, roundBox, sparkle, sprite, stamp, surface, TAU } from './paint.js?v=5.1.1';

const enemyIndex = {grunt:0,rusher:1,shield:2,summoner:3,elite:4,boss:5};
const crateIndex = {recruit:0,buff_rapid:1,buff_nova:2,buff_shield:3,heal:4,obstacle:5};
const enemySizes = [.268,.28,.395,.36,.47,.98];

function runners() {
  const source = art('runners');
  const poses=[];
  // 以头盔中轴和星形背包为锚点。右半周期交换两腿，围巾保持在同一侧。
  const rows=[
    [[207,13,330],[566,16,349],[931,18,350],[1293,20,348]],
    [[198,361,678],[558,368,697],[920,371,695],[1285,371,698]],
    [[199,723,1038],[558,728,1063],[920,729,1064],[1285,732,1066]]
  ];
  for(let i=0;i<3;i++){
    for(let f=0;f<4;f++) {
      const [cx,top,bottom]=rows[i][f];
      const pix=i===0?244:128;
      const w=i===0?322:238;
      const anchor=i===0?.57:.5;
      const image=sprite(source,1448,1086,cx-w*anchor,top,w,bottom-top,pix);
      if(f>=2){
        const lower=Math.round(pix*(i===0?.695:.68));
        const c=image.getContext('2d');
        const temp=surface(image.width,pix-lower,g=>g.drawImage(image,0,-lower));
        c.clearRect(0,lower,image.width,pix-lower);
        c.translate(Math.round(image.width*anchor*2),0);
        c.scale(-1,1);c.drawImage(temp,0,lower);
      }
      poses.push(mipmap(image));
    }
  }
  return poses;
}

function extract(sheetName,cells) {
  const img=art(sheetName);
  return cells.map(([x,y,w,h,pix])=>mipmap(sprite(img,1536,1024,x,y,w,h,pix)));
}

function shieldBubble() {
  return surface(256,256,c=>{
    const g=c.createRadialGradient(128,123,12,128,128,124);
    g.addColorStop(0,'#1ebcff00');g.addColorStop(.68,'#15c0fc0a');
    g.addColorStop(.92,'#32e7ff47');g.addColorStop(1,'#b3fbffba');
    oval(c,128,128,122,122,g,'#76faff',6);
    c.lineCap='round';
    c.lineWidth=8;
    c.strokeStyle='#f4ffffdd';
    c.beginPath();c.arc(128,128,109,3.78,4.4);c.stroke();
    c.lineWidth=4;
    c.beginPath();c.arc(128,128,112,.53,1.12);c.stroke();
    sparkle(c,221,68,16,'#fff');
  });
}

export class Actors {
  constructor() {
    this.frames=runners();
    this.monsters=extract('invaders',[
      [10,17,483,462,180],[523,1,458,491,180],[1044,1,470,479,210],
      [12,501,479,515,212],[497,510,526,486,255],[1029,500,505,500,380]
    ]);
    this.boxes=extract('cargo',[
      [42,22,430,451,148],[552,23,432,450,148],[1065,22,429,450,148],
      [40,532,432,457,148],[516,532,438,457,148],[978,567,558,409,150]
    ]);
    this.shadow=glow('#0c1238');
    this.pulse=glow('#47f7ff');
    this.pink=glow('#ff3289');
    this.amber=glow('#ffbe0c');
    this.bubble=shieldBubble();
  }

  contact(c,x,y,w,alpha=.83){
    const prev=c.globalAlpha;
    c.globalAlpha=prev*alpha;
    c.drawImage(this.shadow,x-w*.58,y-w*.155,w*1.32,w*.34);
    c.globalAlpha=prev;
  }

  drawHero(view,sim) {
    const {ctx:c,height:h,unit}=view;
    const p=sim.player;
    const {x,y}=view.project(p.x,0);
    const size=Math.min(.224*unit,.133*h);
    const clock=sim.time*3;
    const ph=Math.sin(clock*TAU);
    const step= Math.floor(clock*4)%4;
    const foot=y - size*(.008 + Math.abs(ph)*.045 + p.squadBounce*.105);
    const steer=clamp((p.targetX-p.x)*2,-1,1);
    this.contact(c,x,y,size*.92);
    if (p.shieldCharges>0) {
      oval(c,x,y,size*.65,size*.145,'#37ecff39','#8bfdff',2);
    }
    if (p.muzzleFlash>.12) {
      const r=size*(.24+p.muzzleFlash*.2);
      c.globalAlpha=p.muzzleFlash*.84;
      c.drawImage(this.pulse,x-r,foot-size*1.08-r,2*r,2*r);
      sparkle(c,x,foot-size*1.08,size*.135*p.muzzleFlash,'#fff');
      c.globalAlpha=1;
    }
    if (p.hitFlash>0) {
      c.globalAlpha=p.hitFlash*.8;
      c.drawImage(this.pink,x-size,foot-size*1.45,size*2,size*2);
      c.globalAlpha=1;
    }
    c.save();
    c.translate(x,foot);
    c.rotate(.14*steer);
    if(p.invulnTimer>0 && Math.sin(sim.time*45)<0) c.globalAlpha=.64;
    stamp(c,this.frames[step],0,0,size,.57);
    c.restore();
    if (p.shieldCharges>0) {
      const radius=size*(.69+Math.sin(sim.time*4)*.012);
      c.drawImage(this.bubble,x-radius,foot-size*.5-radius,2*radius,2*radius);
      for(let j=0;j<p.shieldCharges;j++){
        const t=j*TAU/3+sim.time*2.1;
        sparkle(c,x+Math.cos(t)*radius,foot-size*.5+Math.sin(t)*radius,.059*size,'#d9ffff');
      }
    }
  }

  drawSquad(view,sim) {
    const {ctx:c,width:w,height:h,unit,nearY}=view;
    const p=sim.player;
    if(p.army<1)return;
    const x=view.project(p.x,0).x;
    const size=Math.min(unit*.102,h*.0575);
    const floor=view.squadFloor;
    const gap=(floor-nearY)/3.55;
    const now=sim.time;
    const run=now*2.98;
    const turn=clamp((p.targetX-p.x)*1.5,-1,1);
    const stagger=(p.army>=25?.11:.055)*gap;
    const jet=!view.options.motion&&p.army>=1000;
    const rows=[2,3,5,7];
    let drawn=0;
    for(let row=0; row<rows.length && drawn<p.army; row++) {
      const count=Math.min(rows[row],p.army-drawn);
      const scale=size*(.9+row*.047);
      const dx=scale*.83;
      const offset=(count-1)*dx*.5;
      const center=clamp(x+(x-w*.5)*row*.022-turn*size*(.16+row*.15),offset+size*.42,w-offset-size*.42);
      for(let i=0;i<count;i++,drawn++){
        const left=i<(count-1)/2;
        const edge=i===0||i===count-1;
        const flank=row===0 ? (left || count===1 ? -1:1)*size*1.22 : (i-(count-1)*.5)*dx;
        const sx=clamp(center+flank,scale*.45,w-scale*.45);
        const sy=nearY+gap*(row+.47)-stagger*Math.abs(i-(count-1)*.5);
        const phase=run+drawn*.284;
        const bounce=Math.max(0,p.squadBounce-row*.06);
        const y=sy-scale*(.07*Math.abs(Math.sin(phase*TAU))+.16*bounce);
        const promoted=(p.army>=80&&edge)||(p.army>=25&&row===0)||(p.army>=500&&row===2);
        const idx=(promoted?8:4)+Math.floor(phase*4)%4;
        this.contact(c,sx,sy,scale*.81,.76);
        if(jet&&edge) {
          c.globalAlpha=.77;
          const r=scale*(.15+.035*Math.sin(now*14+drawn));
          c.drawImage(this.pulse,sx-r,y-r*.83,2*r,2.8*r);
          c.globalAlpha=1;
        }
        if(bounce>.12 && edge) {
          c.globalAlpha=.77*bounce;
          c.drawImage(this.amber,sx-scale*.72,y-scale*1.19,scale*1.44,scale*1.48);
          c.globalAlpha=1;
        }
        stamp(c,this.frames[idx],sx,y,scale);
      }
    }
  }

  drawEnemy(view,e,z,sim) {
    const {ctx:c,unit}=view;
    const p=view.project(e.x,z);
    const idx=enemyIndex[e.type]??0;
    const size=unit*enemySizes[idx]*p.scale*.52;
    const wave=sim.time*(e.type==='rusher'?18:8)+e.wobblePhase;
    const lift=(e.type==='summoner'?(.18+.064*Math.sin(wave*.6)):.093*Math.abs(Math.sin(wave)))*size;
    const x=p.x;
    const y=p.y-lift;
    this.contact(c,x,p.y,size*.95);
    c.save();
    c.translate(x,y);c.rotate(Math.sin(wave)*.067+e.hitFlash*.06);
    stamp(c,this.monsters[idx],0,0,size);
    c.restore();
    if(e.shieldHp>0) {
      c.globalAlpha=.57+e.hitFlash*.38;
      c.drawImage(this.bubble,x-size*.63,y-size*1.12,size*1.26,size*1.26);
      c.globalAlpha=1;
    }
    if(e.hitFlash>0) {
      c.globalAlpha=e.hitFlash;
      c.drawImage(this.amber,x-size*.7,y-size*1.17,size*1.4,size*1.4);
      sparkle(c,x,y-size*.52,size*.22,'#fff');
      c.globalAlpha=1;
    }
    if (size>25 && (e.hp<e.maxHp||e.maxShield>0||idx>=3)) {
      const shield=e.shieldHp>0;
      this.health(c,x,y-size*1.1,size*.81,shield?e.shieldHp/e.maxShield:e.hp/e.maxHp,shield?'#66faff':'#ff6064');
    }
  }

  health(c,x,y,w,k,col) {
    const h=clamp(w*.095,3.5,6);
    roundBox(c,x-w*.5-1.3,y-h*.5-1.3,w+2.6,h+2.6,h,'#23254f');
    roundBox(c,x-w*.5,y-h*.5,Math.max(.1,w*k),h,h,col);
  }

  drawCargo(view,item,z,sim) {
    const {ctx:c,unit}=view;
    const p=view.project(item.x,z);
    const block=item.kind==='obstacle';
    const size=unit*(block?.176:.143)*p.scale;
    const bob=block?0:(Math.sin(sim.time*4.3+item.bobPhase)*.052+.095)*size;
    const x=p.x, y=p.y-bob;
    const idx=block?5:(crateIndex[item.type]??0);
    this.contact(c,x,p.y,size*(block?1.4:1));
    stamp(c,this.boxes[idx],x,y,size);
    if(block) {
      const a=.4+.38*Math.sin(sim.time*9);
      c.globalAlpha=a;
      for (const side of [-1,1]) {
        const r=size*.36;
        c.drawImage(this.amber,x+side*size*.37-r,y-size*.82-r,2*r,2*r);
      }
      c.globalAlpha=1;
    } else {
      if(item.hitFlash>0) {
        c.globalAlpha=item.hitFlash;
        sparkle(c,x-size*.34,y-size*.64,size*.31,'white');
        c.globalAlpha=1;
      }
      if(item.hp<item.maxHp && size>19) this.health(c,x,y-size*1.11,size*.92,item.hp/item.maxHp,'#ffda42');
    }
  }

  drawBoss(view,b,z,sim,fightAge) {
    const {ctx:c,unit,height:h}=view;
    const p=view.project(b.x,z);
    const enraged=b.phase===2;
    const rise=clamp(fightAge/.62);
    const size=Math.min(unit*.93*p.scale,h*.275)*(1+Math.sin(Math.PI*rise)*.115);
    const x=p.x,y=p.y+size*(.192+.04*Math.sin(b.bobPhase));
    const cy=y-size*.5;
    this.contact(c,x,p.y+size*.117,size*1.32);
    c.save();
    c.translate(x,cy);
    c.rotate(b.enrageAnim*.052);
    const pulse=1+.04*Math.sin(sim.time*4);
    const radius=size*.58*pulse;
    c.globalAlpha=enraged?.93:.72;
    c.drawImage(this.pink,-size*.9,-size*.86,size*1.8,size*1.8);
    c.strokeStyle=enraged?'#ff6745':'#dc7dff';
    c.lineWidth=size*.039;
    c.beginPath();c.arc(0,0,radius,0,TAU);c.stroke();
    c.strokeStyle='#fff9c6';c.lineWidth=size*.014;
    for(let i=0;i<8;i++){
      const a=sim.time*(enraged?-1.6:.85)+i*TAU/8;
      c.beginPath();c.arc(0,0,radius,a,a+.38);c.stroke();
      const q=radius+size*.044, v=i%2?.029:.051;
      sparkle(c,Math.cos(a)*q,Math.sin(a)*q,size*v,enraged?'#ffd83d':'#fff');
    }
    c.globalAlpha=1;
    stamp(c,this.monsters[5],0,size*.5,size);
    const core=size*(.18+b.hitFlash*.12+b.enrageAnim*.28);
    c.globalAlpha=.42+b.hitFlash*.44;
    c.drawImage(enraged?this.amber:this.pink,-core,size*.08-core,core*2,core*2);
    sparkle(c,0,size*.08,size*(.055+.04*Math.sin(sim.time*16)),'#ffffff');
    c.restore();
  }
}
