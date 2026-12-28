/**
 * 透视桥面、路边微缩景观和天气。
 * 只缓存一小块重复材质。按相机逆投影把画布的横带映到纹理上，
 * 纹理、坡道标线和栏杆都用同一段真实里程，不依赖渲染帧数。
 */
import { art, clamp, fract, glow, mipmap, noise, oval, path, sprite, stamp, surface, vertical } from './paint.js?v=5.1.1';
import { getBiomeState } from './biomes.js?v=5.1.1';

const skins = [
  {rail:'#e8f7ff',side:'#427084',base:'#284156',accent:'#ff6531',beacon:'#ffef9a',asphalt:'#546f96',mist:'#ffebbc',line:'#fff5cb',weather:'#c5ed3e'},
  {rail:'#8499f4',side:'#473987',base:'#232963',accent:'#d23caf',beacon:'#67ffff',asphalt:'#525083',mist:'#ffae87',line:'#84eaff',weather:'#ffc55e'},
  {rail:'#f3feff',side:'#4186cb',base:'#20579e',accent:'#18a7dd',beacon:'#ffffff',asphalt:'#60b8d6',mist:'#b9f5ff',line:'#faffff',weather:'#ffffff'},
];
const period = 48;
const roadPiece = 512;
const leftPlants=[1,0,3,2,1,3,0,2,3,0,1,3];
const rightPlants=[3,2,0,1,2,0,3,1,0,3,2,1];

// 两段相反的铺装方向在接缝处自然接续，铺到远方也不会突然跳变。
function roadMaterial(index) {
  const sheet=art('decks');
  const [start, end] = [[31,481],[538,997],[1053,1506]][index];
  return surface(roadPiece,2048,(c,w)=>{
    c.drawImage(sheet,start,0,end-start,1024,0,0,w,1024);
    const tint = c.createLinearGradient(0,0,w,0);
    tint.addColorStop(0,'#0923438f');
    tint.addColorStop(.07,'#14254a30');
    tint.addColorStop(.25,'#ffffff05');
    tint.addColorStop(.5,'#11245518');
    tint.addColorStop(.75,'#ffffff04');
    tint.addColorStop(.94,'#00194820');
    tint.addColorStop(1,'#08214e67');
    c.fillStyle = tint;
    c.fillRect(0,0,w,1024);
    c.translate(0,2048); c.scale(1,-1);
    c.drawImage(c.canvas,0,0,w,1024,0,0,w,1024);
  });
}

export class World {
  constructor() {
    this.vistas=Array.from(document.querySelectorAll('#vista img'));
    this.skyCode='';
    this.materials=[0,1,2].map(roadMaterial);
    this.props=[];
    const sheet=art('props');
    const rows=[[4,346],[354,706],[712,1074]];
    const cols=[[2,350],[356,722],[731,1074],[1081,1448]];
    for (const [a,b] of rows) for (const [x,x2] of cols) {
      this.props.push(mipmap(sprite(sheet,1448,1086,x,a,x2-x,b-a,226)));
    }
    this.islands=[];
    const bases=art('islands');
    for (const [a,b] of [[8,675],[731,1404]]) {
      for (const [x,x2] of [[6,350],[366,726],[731,1083]]) {
        this.islands.push(sprite(bases,1086,1448,x,a,x2-x,b-a,385));
      }
    }
    this.halos = skins.map(s => glow(s.beacon));
  }

  resize(view) {
    const {height:h, center:x, horizon:hy, nearY:py, half, sx, sy, ctx} = view;
    this.bands = [];
    const bottom=Math.ceil(sy*h);
    const step = Math.max(3, Math.round((h*sy)/144));
    let y = Math.floor((hy+(py-hy)*.125)*sy);
    while (y < bottom) {
      const y1 = Math.min(bottom,y+step);
      const z0 = view.depth(y/sy);
      const z1 = view.depth(y1/sy);
      const radius = Math.ceil((half * view.factor(y1/sy) + 1)*sx)/sx;
      this.bands.push({y:y/sy,height:(y1-y)/sy,x:x-radius,width:radius*2,
        far:z0/period*1024,len:(z0-z1)/period*1024});
      y = y1;
    }
    this.fog = skins.map(s=>vertical(ctx,hy,hy+(py-hy)*.4,[
      [0,s.mist],[.2,s.mist+'e1'],[.37,s.mist+'9e'],[.7,s.mist+'23'],[1,s.mist+'00']
    ]));
    this.mistMask=vertical(ctx,hy,hy+(py-hy)*.196,[[0,'#000'],[.34,'#000'],[.61,'#0009'],[1,'#0000']]);
    this.direction = view.factor(h);
    this.cutoff = view.depth(h) - 2;
  }

  draw(view, sim, biome) {
    const {ctx:c}=view;
    this.setVista(biome);
    this.roadside(view,sim);
    this.deck(view,sim.distance,biome.curIndex);
    if (biome.blend>0) {
      c.globalAlpha=biome.blend;
      this.deck(view,sim.distance,biome.nextIndex);
      c.globalAlpha=1;
    }
    this.rails(view,sim.distance,biome);
    // 将远端桥面自然融进拱门的光，不把硬三角盖在远景上。
    c.globalCompositeOperation='destination-out';
    c.fillStyle=this.mistMask;
    c.fillRect(0,0,view.width,view.horizon+(view.nearY-view.horizon)*.2);
    c.globalCompositeOperation='source-over';
  }

  setVista({curIndex:k,nextIndex:n,blend}) {
    const code = k*1000+Math.round(blend*120);
    if(code === this.skyCode) return;
    this.skyCode=code;
    this.vistas.forEach((el,i)=>{
      el.style.zIndex = i === k ? -2 : -1;
      el.style.opacity = i === k ? '1' : i === n ? blend.toFixed(3) : '0';
    });
  }

  deck(view,distance,index) {
    const c=view.ctx;
    const offset=distance/period*1024;
    const source=this.materials[index];
    const {center:x,horizon:y,half}=view;
    const size=half*this.direction;
    if (c.globalAlpha===1) path(c,[x,y,x+size,view.height,x-size,view.height],skins[index].asphalt);
    for(const b of this.bands) {
      // 正数取模让起点附近的负相对距离也能正确滚动。
      const start=(2048-(b.far+offset)%2048)%2048;
      if(start+b.len<=2048) {
        c.drawImage(source,0,start,roadPiece,b.len,b.x,b.y,b.width,b.height);
      } else {
        const n=2048-start;
        const cut=b.height*n/b.len;
        c.drawImage(source,0,start,roadPiece,n,b.x,b.y,b.width,cut+.25);
        c.drawImage(source,0,0,roadPiece,b.len-n,b.x,b.y+cut,b.width,b.height-cut);
      }
    }
  }

  rails(view,d,biome) {
    const {ctx:c,center:x,horizon:hy,height:h,half}=view;
    const n=biome.blend>.5?biome.nextIndex:biome.curIndex;
    const mat=skins[n], end=half*this.direction;
    const stripe=(left,right,col)=>path(c,[x,hy, x+end*left,h, x+end*right,h],col);
    for (const side of [-1,1]) {
      stripe(.94*side,1.09*side,mat.base);
      stripe(.95*side,.986*side,mat.side);
      stripe(.941*side,.948*side,'#cfedff');
      stripe(.93*side,.941*side, n===0?'#ffc73c':mat.beacon);
      stripe(.913*side,.929*side,'#13255381');
      stripe(.988*side,1.076*side,mat.rail);
      stripe(1.055*side,1.061*side,'#fff');
      stripe(.995*side,1.008*side,'#21447559');
      stripe(.978*side,.989*side,mat.accent);
      stripe(.96*side,.97*side,mat.beacon);
    }
    stripe(-.011,.011, n===2?'#236fc350':'#13214f46');
    const begin=Math.floor((d+this.cutoff-8)/6);
    // 护栏块、带反光帽的间隔灯、中间分道线和间歇方向标。
    for(let i=begin+26; i>=begin; i--){
      const z=i*6-d;
      const near=view.project(0,z), far=view.project(0,z+3.1);
      const a=half*near.scale, b=half*far.scale;
      if(far.y>h+10) continue;
      const band=(l,r,color) => path(c,[x+a*l,near.y,x+b*l,far.y,x+b*r,far.y,x+a*r,near.y],color);
      band(-.011,.011,mat.line);
      if(i%4===0 && z<94){
        for(const side of [-1,1]) {
          const px=x+side*a*.5, v=near.y;
          path(c,[px-a*.11,v,px,v-a*.073,px+a*.11,v,px+a*.105,v+a*.053,px,v-a*.014,px-a*.105,v+a*.053],n===2?'#ffffff69':'#e5fdff38');
        }
      }
      for(const side of [-1,1]) {
        band(side*.998,side*1.075,mat.accent);
        band(side*1.05,side*1.074,'#ffffff54');
        if(i%2===0){
          const tx=x+side*a*1.036, ty=near.y, sw=a*.036;
          this.light(c,tx,ty,sw,mat,n);
        }
      }
    }
    path(c,[x,hy,x+end*1.1,h,x-end*1.1,h],this.fog[n]);
  }

  light(c,x,y,s,mat,n) {
    if(s<1.25 || y>this.bands.at(-1).y+s*7) return;
    const dir=n===1?6.5:3.65;
    const top=y-s*dir;
    path(c,[x-s,y,x-s*.8,top,x+s*.85,top,x+s,y],mat.base);
    path(c,[x-s*.77,y,x-s*.54,top,x-s*.16,top,x-s*.16,y],mat.side);
    oval(c,x,y,s,s*.22,mat.side);
    c.fillStyle=mat.beacon;c.fillRect(x-s*.68,top,1.36*s,s*1.6);
    oval(c,x,top,s*.72,s*.3,'#fff');
    c.drawImage(this.halos[n],x-s*2.5,top-s*1.85,s*5,s*5);
  }

  roadside(view,sim) {
    const {ctx:c,width:w,height:h,unit}=view;
    const d=sim.distance;
    // 每件道具锚在不同高低的外墙/悬岛上。透视越近，掠过视野的速度越快。
    const first=Math.floor((d-12)/21);
    for(let i=first+7;i>=first;i--){
      for(const side of [-1,1]) {
        const key=i*13+side*87;
        const z=i*21+noise(key)*7+side*5-d;
        if(z<-11||z>118)continue;
        const area=getBiomeState(d+z,sim.mode);
        const k=area.blend>.5?area.nextIndex:area.curIndex;
        const pattern=side<0?leftPlants:rightPlants;
        const id=pattern[(i+pattern.length)%pattern.length];
        const img=this.props[k*4+id];
        const distance=1.68 + noise(key+5)*.68;
        const p=view.project(side*distance,z);
        const size=unit*(.302+.133*noise(key+8))*p.scale;
        let y=p.y+size*(.59+.55*noise(key+4));
        const edge=Math.min(p.x,w-p.x);
        if (edge < -size*.6) continue;
        let strength=clamp((110-z)/48);
        if(w+2<innerWidth)strength*=clamp((edge-size*.48)/(unit*.12));
        if (strength<.01) continue;
        c.globalAlpha=strength;
        if(k===1 && id===3) {
          y-=size*.44;
          y+=Math.sin(sim.time*2.2+key)*size*.055;
          stamp(c,img,p.x,y,size*.7);
        } else {
          const island=this.islands[k+(i%2===0?3:0)];
          const baseWidth=size*(id===3?1.01:.93);
          const top=y-size*.235;
          const baseHeight=baseWidth*island.height/island.width;
          c.drawImage(island,p.x-baseWidth*.5,top,baseWidth,baseHeight);
          oval(c,p.x+size*.025,y-size*.071,size*.365,size*.073,'#0d244d52');
          stamp(c,img,p.x,y,size*(id===3?.78:id===1?.88:.93));
        }
      }
    }
    c.globalAlpha=1;
  }

  weather(view,sim,n) {
    const {ctx:c,width:w,height:h}=view;
    const time=sim.time;
    const count=n===2?32:16;
    for(let i=0;i<count;i++){
      const t=fract(i*.717+time*(.115+.017*(i%4)));
      const x=fract(i*.38+Math.sin(time*1.25+i)*.04+time*.025)*w;
      const y=h*t;
      const a=clamp(Math.min(t,1-t)*10);
      c.globalAlpha=a*(Math.abs(x-w*.5)<w*.27?.26:.76);
      const r=(1.5+(i%3)*.83)*(.6+t);
      if(n===0) {
        c.beginPath();
        c.ellipse(x,y,r*1.65,r*.72,time*2+i,0,Math.PI*2);
        c.fillStyle=i%2?'#ffff80':'#b5fa34'; c.fill();
      } else if(n===1) {
        c.fillStyle='#ffdf9a';c.fillRect(x,y,1.3,2*r);
      } else oval(c,x,y,r*.83,r*.83,'#fff');
    }
    c.globalAlpha=1;
  }
}
