// Independent, temporary, loopback-only Chrome and Python SimpleHTTP test harness.
// Never attach to an existing browser or serve the parent of the project.
import fs from 'node:fs';
import path from 'node:path';
import {tmpdir} from 'node:os';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {fileURLToPath} from 'node:url';
import {gunzipSync} from 'node:zlib';
import assert from 'node:assert/strict';

export const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const sleep = ms => new Promise(resolve=>setTimeout(resolve,ms));
export const legacyFiles = (version = '3.2') => {
  assert.ok(['3.2', '4', '5'].includes(version));
  return JSON.parse(gunzipSync(fs.readFileSync(path.join(root,'tests/fixtures/served-v'+version+'.json.gz'))));
};

export function installGame(dir, old = false, source = root) {
  if (old) {
    const date = new Date(Date.now() - 4*3600000);
    if (old === '4' || old === '5') fs.cpSync(path.join(source,'assets'),path.join(dir,'assets'),{recursive:true});
    for (const [file,contents] of Object.entries(legacyFiles(old === '4' || old === '5' ? old : '3.2'))) {
      if (!/^(index\.html|css\/style\.css|src\/\w+\.js)$/.test(file)) throw new Error('Invalid fixture path');
      const target = path.join(dir,file);
      fs.mkdirSync(path.dirname(target), {recursive:true});
      fs.writeFileSync(target,contents);
      fs.utimesSync(target,date,date);
    }
  } else {
    for (const name of ['index.html','src','css','assets']) {
      fs.cpSync(path.join(source,name),path.join(dir,name),{recursive:true});
    }
  }
}

async function stop(child) {
  if (!child || child.exitCode !== null || child.signalCode !== null) return;
  const closed=once(child,'close').catch(()=>{});
  child.kill('SIGTERM');
  const timer=setTimeout(()=>child.kill('SIGKILL'),4500);
  try {await closed;} finally {clearTimeout(timer);}
}

async function expectLine(child, stream, pattern) {
  return new Promise((resolve,reject)=>{
    let history='';
    const giveUp=()=>{clearTimeout(timer);reject(new Error('Startup error '+history.slice(-1800)));};
    const timer=setTimeout(giveUp,20000);
    child.once('error',giveUp);
    child.once('close',giveUp);
    stream.on('data',chunk=>{
      history=(history+chunk.toString()).slice(-5000);
      const match=history.match(pattern);
      if (!match) return;
      clearTimeout(timer);
      child.off('error',giveUp);
      child.off('close',giveUp);
      resolve(match[1]);
    });
  });
}

export class CDPClient {
  constructor(wsUrl) {
    this.wsUrl=wsUrl;
    this.pending=new Map();
    this.listeners=new Map();
    this.nextId=1;
    this.errors=[];
    this.requests=[];
    this.responses=[];
    this.cacheHits=new Set();
  }
  async connect() {
    this.ws=new WebSocket(this.wsUrl);
    await new Promise((resolve,reject)=>{
      this.ws.addEventListener('open',resolve,{once:true});
      this.ws.addEventListener('error',reject,{once:true});
    });
    this.ws.addEventListener('message', evt=>{
      const msg=JSON.parse(evt.data);
      if (msg.id && this.pending.has(msg.id)) {
        const {resolve,reject,timer}=this.pending.get(msg.id);
        clearTimeout(timer);
        this.pending.delete(msg.id);
        if (msg.error) reject(new Error(JSON.stringify(msg.error)));
        else resolve(msg.result);
      } else if (msg.method) {
        for (const fn of this.listeners.get(msg.method)||[]) fn(msg.params);
      }
    });
    this.ws.addEventListener('close',()=>{
      for (const {reject,timer} of this.pending.values()) {
        clearTimeout(timer);reject(new Error('Chrome connection closed'));
      }
      this.pending.clear();
    });
    this.on('Runtime.exceptionThrown', p=>this.errors.push(p.exceptionDetails?.exception?.description || p.exceptionDetails?.text));
    this.on('Runtime.consoleAPICalled', p=>{if(p.type==='error')this.errors.push(p.args.map(a=>a.description||a.value).join(' '));});
    this.on('Network.requestWillBeSent', p=>{
      const url=p.request.url;
      if (url.startsWith('http') && !url.startsWith('http://127.0.0.1:')) this.errors.push('Non-local URL '+url.slice(0,100));
      if (!url.startsWith('data:')) this.requests.push({id:p.requestId,url});
    });
    this.on('Network.requestServedFromCache',p=>this.cacheHits.add(p.requestId));
    this.on('Network.responseReceived',p=>{
      const r=p.response;
      if (!r.url.startsWith('data:')) this.responses.push({id:p.requestId,url:r.url,status:r.status,disk:!!r.fromDiskCache,headers:r.headers});
      if(r.status>=400&&!r.url.endsWith('/favicon.ico')) this.errors.push(r.status+' '+r.url);
    });
    for (const n of ['Page','Runtime','Network']) await this.send(n+'.enable');
  }
  on(method,fn) {
    if(!this.listeners.has(method)) this.listeners.set(method,[]);
    this.listeners.get(method).push(fn);
  }
  send(method,params={}) {
    const id=this.nextId++;
    return new Promise((resolve,reject)=>{
      const timer=setTimeout(()=>{this.pending.delete(id);reject(new Error(method+' timeout'));},45000);
      this.pending.set(id,{resolve,reject,timer});
      this.ws.send(JSON.stringify({id,method,params}));
    });
  }
  async eval(expression) {
    const res=await this.send('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true});
    if(res.exceptionDetails) throw new Error(res.exceptionDetails.exception?.description||JSON.stringify(res.exceptionDetails));
    return res.result?.value;
  }
  async waitFor(expression,timeout=12000) {
    const start=Date.now();
    while(Date.now()-start<timeout) {
      if(await this.eval(expression)) return;
      await sleep(35);
    }
    throw new Error('Timed out waiting for '+expression+' '+JSON.stringify(this.errors));
  }
  async viewport(width,height,deviceScaleFactor=1,mobile=false) {
    await this.send('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor,mobile});
    await this.send('Emulation.setTouchEmulationEnabled',{enabled:mobile,maxTouchPoints:5});
  }
  async navigate(url,reload=false) {
    const loaded=new Promise(resolve=>this.on('Page.loadEventFired',resolve));
    if (reload) await this.send('Page.reload',{ignoreCache:false});
    else await this.send('Page.navigate',{url});
    let timer;
    try {await Promise.race([loaded,new Promise((_,reject)=>{timer=setTimeout(()=>reject(new Error('Load timeout')),18000)})]);}
    finally {clearTimeout(timer);}
    await this.waitFor("window.__GAME__?.sim?.state==='ready' && !document.querySelector('#btn-start').disabled");
    await this.eval('document.fonts.ready.then(()=>true)');
  }
  async screenshot(filePath) {
    const {data}=await this.send('Page.captureScreenshot',{format:'png'});
    fs.mkdirSync(path.dirname(filePath),{recursive:true});
    fs.writeFileSync(filePath,Buffer.from(data,'base64'));
  }
  async center(id) {
    const pos=await this.eval('(()=>{const r=document.getElementById('+JSON.stringify(id)+').getBoundingClientRect(); return {x:r.left+r.width/2,y:r.top+r.height/2,width:r.width,height:r.height}})()');
    assert.ok(pos.width>0&&pos.height>0,id+' has no visible area');
    return {x:pos.x,y:pos.y};
  }
  async click(idOrPosition,touch=false) {
    const pt=typeof idOrPosition==='string'?await this.center(idOrPosition):idOrPosition;
    if (touch) {
      await this.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[pt]});
      await this.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
    } else {
      for(const type of ['mousePressed','mouseReleased']) await this.send('Input.dispatchMouseEvent',{type,...pt,button:'left',clickCount:1});
    }
  }
  async key(code,key=code,hold=10) {
    const vk=({Space:32,Escape:27,ArrowLeft:37,ArrowRight:39,Numpad4:100,Numpad6:102})[code]||key.toUpperCase().charCodeAt(0);
    const evt={code,key,windowsVirtualKeyCode:vk};
    await this.send('Input.dispatchKeyEvent',{type:'keyDown',...evt});
    await sleep(hold);
    await this.send('Input.dispatchKeyEvent',{type:'keyUp',...evt});
  }
  async wheel(deltaY,deltaX=0,modifiers=0) {
    await this.send('Input.dispatchMouseEvent',{type:'mouseWheel',x:120,y:200,deltaY,deltaX,modifiers});
  }
  close(){this.ws?.close();}
}

export async function withBrowser(job, {old=false,source=root,software=false,serve=true}={}) {
  const base=fs.mkdtempSync(path.join(tmpdir(),'legion-v5-test-'));
  const dir=path.join(base,'serve');
  const profile=path.join(base,'profile');
  let server, chrome, cdp, url;
  const logs=[];
  try {
    if(serve){
      installGame(dir,old,source);
      server=spawn(process.env.PYTHON||'python3',['-u','-m','http.server','0','--bind','127.0.0.1','--directory',dir],{windowsHide:true,stdio:['ignore','pipe','pipe']});
      server.stderr.on('data',buf=>logs.push(buf.toString()));
      const port=await expectLine(server,server.stdout,/port (\d+)\b/);
      url='http://127.0.0.1:'+port+'/';
    }
    chrome=spawn(process.env.CHROME||'google-chrome',[
      '--headless=new','--no-first-run','--no-default-browser-check','--disable-background-networking',
      '--disable-sync','--disable-component-update','--disable-domain-reliability','--disable-default-apps',
      '--disable-extensions','--disable-dev-shm-usage','--mute-audio','--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1',
      ...(software?['--disable-gpu']:[]),'--remote-debugging-port=0','--user-data-dir='+profile,'--window-size=1280,860','about:blank'
    ],{windowsHide:true,stdio:['ignore','ignore','pipe']});
    const port=await expectLine(chrome,chrome.stderr,/DevTools listening on ws:\/\/127\.0\.0\.1:(\d+)\//);
    const targets=await (await fetch('http://127.0.0.1:'+port+'/json/list')).json();
    const target=targets.find(t=>t.type==='page'&&t.url==='about:blank');
    assert.ok(target,'Independent Chrome tab');
    cdp=new CDPClient(target.webSocketDebuggerUrl);
    await cdp.connect();
    const result=await job({cdp,url,dir,logs});
    assert.deepEqual(cdp.errors,[],'Browser errors');
    return result;
  } finally {
    cdp?.close();
    await Promise.all([stop(chrome),stop(server)]);
    const temp=fs.realpathSync(base);
    assert.equal(path.dirname(temp),fs.realpathSync(tmpdir()));
    assert.ok(path.basename(temp).startsWith('legion-v5-test-'));
    fs.rmSync(temp,{recursive:true,force:true,maxRetries:6,retryDelay:100});
  }
}
