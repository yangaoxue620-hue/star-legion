// 光幕按材质预烘焙为透明小贴图，数值、充能进度与反转标识来自实时的 gate。
import { formatGateLabel, getGateSentiment, getGateSubLabel } from './mathGate.js?v=5.1.1';
import { art, clamp, fract, label, oval, path, roundBox, sparkle, sprite, surface, vertical } from './paint.js?v=5.1.1';

const themes = {
  answer: ['#251973','#6440e9','#bc8aff','#eff4ff'],
  positive: ['#006957','#00bd73','#8dff70','#dcffd5'],
  multiply: ['#003b96','#0088fe','#4afaff','#ddfcff'],
  negative: ['#a71738','#fb3145','#ff9564','#ffe5c4'],
  special: ['#542092','#a34df6','#ff9dfa','#ffedfe'],
  charged: ['#a84607','#ff9705','#ffe450','#fff6c8'],
};

function shell([dark,base,bright,pale]) {
  return surface(400,256,c=>{
    // 能量幕、金属基座、边柱和有色玻璃顶盖。
    c.lineJoin='round';
    const pane=vertical(c,15,238,[[0,base+'f2'],[.45,base+'bb'],[.72,base+'4f'],[1,bright+'a7']]);
    roundBox(c,21,24,358,205,17,pane,bright,5);
    for(let i=0;i<6;i++) {
      const tx=36+i*56;
      path(c,[tx,80,tx+20,80,tx-5,213,tx-18,213],pale+'21');
    }
    roundBox(c,14,219,372,12,6,dark);
    roundBox(c,15,214,370,10,5,bright);
    roundBox(c,20,214,360,4,2,'white');
    for(const flip of [false,true]){
      c.save();
      if(flip) {c.translate(400,0);c.scale(-1,1);}
      roundBox(c,9,49,27,188,10,'#13335b','#102548',5);
      roundBox(c,12,54,19,167,7,'#83b5dc');
      roundBox(c,15,66,14,147,5,dark);
      roundBox(c,20,82,7,110,4,bright);
      roundBox(c,24,88,3,83,1,'white');
      path(c,[5,211,12,190,32,190,50,221,50,238,5,238],'#527297','#142747',5);
      path(c,[7,210,14,194,31,194,42,210],pale);
      roundBox(c,10,218,31,8,4,bright);
      c.restore();
    }
    const trim=vertical(c,9,130,[[0,pale],[.35,bright],[.62,base],[1,dark]]);
    const enamel=vertical(c,18,128,[[0,bright],[.29,base],[.65,base],[1,dark]]);
    roundBox(c,6,8,388,135,31,dark,'#0c274d',7);
    roundBox(c,6,7,388,125,28,trim,pale,4);
    roundBox(c,16,17,368,107,23,enamel,dark,3);
    roundBox(c,22,20,356,45,19,vertical(c,20,65,[[0,'#ffffff76'],[1,'#ffffff13']]));
    roundBox(c,42,22,78,5,3,'#ffffffc8');
    for(const x of [28,372]) {
      oval(c,x,72,7,8,dark);
      oval(c,x,71,4.5,4.5,pale);
    }
  });
}

export class Gates {
  constructor() {
    this.shells=Object.fromEntries(Object.entries(themes).map(([name,t])=>[name,shell(t)]));
    this.bolt=sprite(art('tokens'),1024,512,260,257,224,252,90);
  }
  draw(view,gate,z,time,plateOnly=false) {
    if(gate.pairLocked||gate.triggered) return;
    const {ctx:c,half,height:h}=view;
    const opinion=gate.op==='answer'?'answer':getGateSentiment(gate);
    const key=gate.shootable&&gate.value>=0&&gate.upgradeSteps?'charged':opinion;
    const [dark,base,bright,pale]=themes[key];
    const p=view.project(gate.x,z);
    const width=p.scale*half*.99;
    const height=Math.min(width*.665,h*.208*p.scale);
    const x=p.x,y=p.y-height*.93;
    const shine=fract(time*.92);
    c.save();
    c.globalAlpha=clamp((121-z)*.072,.4,1);
    if(plateOnly) {
      c.beginPath();
      c.rect(x-width/2,y,width,height*.53);
      c.clip();
    }
    // 在路面反射同色光，不遮掉路上的敌人和车道线。
    const reach=height*.34;
    path(c,[x-width*.43,p.y,x+width*.43,p.y,x+width*.47,p.y+reach,x-width*.47,p.y+reach],
      vertical(c,p.y,p.y+reach,[[0,base+'ad'],[1,base+'00']]));
    c.drawImage(this.shells[key],x-width/2,y,width,height);
    const flash=gate.hitFlash;
    const bounce=1+.09*gate.popAnim;
    const tx=gate.shootable?x+width*.035:x;
    const value=formatGateLabel(gate);
    const size=Math.min(width*.293,height*.427)*bounce;
    const maxText=width*(gate.shootable?.66:.8);
    const fontSize=Math.min(size,maxText/(value.length*(gate.op==='buff'?.98:.57)));
    const ty=y+height*.278;
    if(gate.shootable){
      c.drawImage(this.bolt,x-width*.42,y+height*.142,width*.146,height*.28);
    }
    label(c,value,tx,ty+size*.045,fontSize,'#ffffff',dark,.166,maxText);
    if (width>85 || (gate.shootable&&width>65)) {
      const sub=gate.op==='answer'?(gate.lane===0?'左侧答案':'右侧答案'):gate.shootable&&gate.value>=gate.maxValue?'充能已满':getGateSubLabel(gate);
      const subSize=clamp(width*.094,9,16);
      const cy=y+height*.684;
      const sw=Math.min(width*.85,subSize*(sub.length+.95));
      roundBox(c,x-sw/2,cy-subSize*.76,sw,subSize*1.49,subSize*.62,dark+'dd');
      label(c,sub,x,cy,subSize,'#fff',null,0,sw*.89);
    }
    if(gate.shootable) {
      const amount=gate.value>=gate.maxValue?1:clamp(gate.chargeDamage/(gate.stepHp||18));
      roundBox(c,x-width*.34,y+height*.793,width*.68,height*.05,4,dark);
      if(amount>0)roundBox(c,x-width*.34,y+height*.793,width*.68*amount,height*.05,4,pale);
      if(flash>0) {
        c.globalAlpha*=flash;
        sparkle(c,x-width*.37,y+height*.22,width*.102,'#fff');
        sparkle(c,x+width*.416,y+height*.38,width*.08,pale);
      }
    } else {
      c.globalAlpha*=.25+.38*Math.sin(shine*Math.PI);
      roundBox(c,x-width*.4,y+height*(.83-.25*shine),width*.8,1.25,1,bright);
    }
    c.restore();
  }
}
