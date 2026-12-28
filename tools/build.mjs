/**
 * Assemble a double-clickable file without npm packages or network access.
 * The project only uses named imports/exports, local modules and WebP art.
 * Each module gets its own closure and can only be initialized once.
 */
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import assert from 'node:assert/strict';
import {APP_VERSION} from '../src/version.js';

const ROOT=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const file = name=>fs.readFileSync(path.join(ROOT,name),'utf8');
const output='星途军团-V'+APP_VERSION+'.html';
const seen=new Set(), pending=new Set(), chunks=[];
const nameOf=f=>'mod_'+path.basename(f,'.js');
function bundle(f) {
  if (seen.has(f))return;
  assert.match(f,/^src\/[\w-]+\.js$/);
  assert.ok(!pending.has(f),'Circular module '+f);
  pending.add(f);
  let source=file(f);
  source=source.replace(/^import\s*\{([^}]+)\}\s*from\s*['"]\.\/([\w-]+\.js)\?v=([\d.]+)['"];?/gm,
    (_,names,dep,version)=>{
      assert.equal(version,APP_VERSION,'Version in '+f);
      bundle('src/'+dep);
      return 'const {'+names+'} = '+nameOf(dep)+';';
    });
  const names=[];
  source=source.replace(/^export\s+(class|const|function)\s+(\w+)/gm,(_,kind,name)=>{
    names.push(name); return kind+' '+name;
  });
  assert.doesNotMatch(source,/^\s*(?:import|export)\b/m,'Unhandled module syntax '+f);
  assert.ok(!source.includes('</script>'));
  chunks.push('// '+f+'\nconst '+nameOf(f)+' = (()=>{\n'+source+'\nreturn {'+names.join(', ')+'};\n})();');
  pending.delete(f);
  seen.add(f);
}
bundle('src/main.js');
// 单文件的三个界面图集同时供 CSS 和 Canvas 使用。只嵌入一次，从预载图创建 CSS 变量。
const shared=[];
const css=file('css/style.css').replace(/  (--[\w-]+): url\("\.\.\/assets\/([\w-]+)\.webp\?v=([\d.]+)"\);/g,
  (_,variable,id,v)=>{
    assert.equal(v,APP_VERSION);
    shared.push([variable,'art-'+id]);
    return '';
  });
assert.equal(shared.length,3);
const bindArt=shared.map(([variable,id])=>
  `document.documentElement.style.setProperty('${variable}','url("'+document.getElementById('${id}').src+'")');`
).join('\n');
let html=file('index.html');
const version='?v='+APP_VERSION;
assert.ok(html.includes('data-app-version="'+APP_VERSION+'"'));
assert.ok(css.includes('--app-version: "'+APP_VERSION+'"'));
assert.ok(html.includes('src="./src/main.js'+version+'"'));
assert.ok(html.includes('href="./css/style.css'+version+'"'));
html=html.replace(/<!-- local-start -->[\s\S]*?<!-- local-end -->/,'<!-- Fully offline edition '+APP_VERSION+' -->');
html=html.replace(/<link rel="stylesheet" [^>]+>/,()=>'<style>\n'+css+'\n</style>');
const images=new Set();
html=html.replace(/\.\.?\/assets\/([\w-]+\.webp)\?v=([\d.]+)/g,(_,name,v)=>{
  assert.equal(v,APP_VERSION,'Version for '+name);
  images.add(name);
  return 'data:image/webp;base64,'+fs.readFileSync(path.join(ROOT,'assets',name)).toString('base64');
});
const musicAssets=new Set();
const bundledSource=chunks.join('\n\n').replace(/\.\/assets\/(music-[\w-]+\.mp3)\?v=([\d.]+)/g,(_,name,v)=>{
  assert.equal(v,APP_VERSION,'Version for '+name);
  musicAssets.add(name);
  return 'data:audio/mpeg;base64,'+fs.readFileSync(path.join(ROOT,'assets',name)).toString('base64');
});
assert.equal(musicAssets.size,3);
html=html.replace(/<script type="module" src="[^"]+"><\/script>/,()=>'<script>\n(()=>{\n"use strict";\n'+bindArt+'\n'+bundledSource+'\n})();\n</script>');
assert.doesNotMatch(html,/(?:src|srcset)="(?!data:)|\.\.?\/assets\/|<script type="module"/);
assert.equal((html.match(/data:image\/webp;base64,/g)||[]).length,images.size);
for (const [,id] of shared) assert.ok(html.includes('id="'+id+'"'));
assert.equal(images.size,fs.readdirSync(path.join(ROOT,'assets')).filter(x=>x.endsWith('.webp')).length);
const target=path.join(ROOT,output);
fs.writeFileSync(target,html);
console.log(output+' v'+APP_VERSION+' · '+seen.size+' modules · '+images.size+' images · '+Buffer.byteLength(html)+' bytes');
