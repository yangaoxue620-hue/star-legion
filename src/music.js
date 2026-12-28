/** Original BGM player; uses the existing SFX AudioContext without changing the SFX engine.
 * Native WebAudio decoded buffers loop sample-accurately. Pause/mute retain playback position,
 * scene changes crossfade, and stale asynchronous decodes cannot start an obsolete track.
 */
export const MUSIC_TRACKS = {
  menu:'./assets/music-menu.mp3?v=5.1.1',
  run:'./assets/music-run.mp3?v=5.1.1',
  boss:'./assets/music-boss.mp3?v=5.1.1',
};

export class MusicEngine {
  constructor(sound) {
    this.sound=sound;
    this.scene='menu';
    this.enabled=true;
    this.muted=false;
    this.hidden=false;
    this.volume=.42;
    this.master=null;
    this.ctx=null;
    this.active=null;
    this.offsets=new Map();
    this.cache=new Map();
    this.pending=null;
    this.revision=0;
    this.error=null;
    this.unlocked=false;
  }
  unlock() {
    this.sound.unlock();
    const ctx=this.sound.ctx;
    if (!ctx) return;
    this.unlocked=true;
    if(this.ctx!==ctx) {
      this.ctx=ctx;
      this.master=ctx.createGain();
      this.master.gain.value=this.volume*.46;
      this.master.connect(ctx.destination);
      ctx.addEventListener?.('statechange',()=>this.reconcile());
    }
    this.reconcile();
  }
  setPreferences({enabled,muted,volume}) {
    this.enabled=!!enabled;
    this.muted=!!muted;
    this.volume=Number.isFinite(volume)?Math.max(0,Math.min(1,volume)):.42;
    if(this.master && this.ctx) {
      this.master.gain.cancelScheduledValues(this.ctx.currentTime);
      this.master.gain.setTargetAtTime(this.volume*.46,this.ctx.currentTime,.04);
    }
    this.reconcile();
  }
  setHidden(hidden) {
    if(this.hidden!==!!hidden) {
      this.hidden=!!hidden;
      this.reconcile();
    }
  }
  setScene(scene) {
    if(this.scene!==scene) {
      this.scene=scene;
      this.reconcile();
    }
  }
  wanted() {
    return this.unlocked && this.ctx?.state==='running' && this.enabled && !this.muted &&
      !this.hidden && Object.hasOwn(MUSIC_TRACKS,this.scene) ? this.scene : null;
  }
  async load(key) {
    if(this.cache.has(key))return this.cache.get(key);
    const task=(async()=>{
      const url=MUSIC_TRACKS[key];
      let data;
      if(url.startsWith('data:')) {
        const raw=atob(url.slice(url.indexOf(',')+1));
        const bytes=new Uint8Array(raw.length);
        for(let i=0;i<raw.length;i++)bytes[i]=raw.charCodeAt(i);
        data=bytes.buffer;
      } else {
        const response=await fetch(url);
        if(!response.ok)throw new Error('音乐资源 '+response.status);
        data=await response.arrayBuffer();
      }
      return await this.ctx.decodeAudioData(data);
    })();
    this.cache.set(key,task);
    try { return await task; }
    catch(e){if(this.cache.get(key)===task)this.cache.delete(key);throw e;}
  }
  stopActive(fade=.18) {
    const old=this.active;
    if(!old)return;
    this.active=null;
    const now=this.ctx.currentTime;
    const pos=((old.offset+Math.max(0,now-old.started))%old.buffer.duration);
    this.offsets.set(old.key,pos);
    try {
      old.gain.gain.cancelScheduledValues(now);
      old.gain.gain.setValueAtTime(old.gain.gain.value,now);
      old.gain.gain.linearRampToValueAtTime(0,now+fade);
      old.source.stop(now+fade+.02);
    }catch{}
  }
  reconcile() {
    if(!this.ctx || !this.master)return;
    const key=this.wanted();
    if(this.active?.key===key) {
      // When A is still audible while B decodes, moving back to A invalidates B.
      if(this.pending && this.pending.key!==key){this.revision++;this.pending=null;}
      return;
    }
    if(this.pending?.key===key && key!==null) return;
    const token=++this.revision;
    this.pending=null;
    if(!key) {this.stopActive(.06);return;}
    // Let current scene play during decode. Do not make loading part of the game startup path.
    this.pending={key,token};
    this.load(key).then(buffer=>{
      if(token!==this.revision||key!==this.wanted())return;
      this.pending=null;
      this.error=null;
      this.stopActive(.24);
      const now=this.ctx.currentTime;
      const source=this.ctx.createBufferSource(), gain=this.ctx.createGain();
      source.buffer=buffer;source.loop=true;source.loopStart=0;source.loopEnd=buffer.duration;
      source.connect(gain);gain.connect(this.master);
      gain.gain.setValueAtTime(0,now);
      gain.gain.linearRampToValueAtTime(1,now+.24);
      const offset=(this.offsets.get(key)||0)%buffer.duration;
      source.onended=()=>{try{source.disconnect();gain.disconnect();}catch{}};
      source.start(now,offset);
      this.active={key,buffer,source,gain,started:now,offset};
    }).catch(e=>{
      if(token!==this.revision)return;
      this.pending=null;this.error=String(e);
      this.stopActive(.1);
      // Failure is isolated to BGM, never blocks game start or original effects.
    });
  }
  status() {
    return {scene:this.scene,playing:this.active?.key||null,loading:this.pending?.key||null,
      enabled:this.enabled,muted:this.muted,hidden:this.hidden,volume:this.volume,
      position:this.active?(this.active.offset+Math.max(0,this.ctx.currentTime-this.active.started))%this.active.buffer.duration:null,
      duration:this.active?.buffer.duration||null,ctx:this.ctx?.state||null,error:this.error};
  }
}
