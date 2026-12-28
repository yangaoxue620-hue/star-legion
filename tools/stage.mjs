// 将自包含 HTML 复制为静态站点根入口。清单在站点目录之外，不带源码、测试或旧版本。
import {APP_VERSION} from '../src/version.js';
import fs from 'node:fs';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {fileURLToPath} from 'node:url';
import assert from 'node:assert/strict';
const root=fileURLToPath(new URL('../',import.meta.url));
const name='static-v'+APP_VERSION;
const dir=path.join(root,name);
const source=path.join(root,'星途军团-V'+APP_VERSION+'.html');
const bytes=fs.readFileSync(source);
assert.ok(bytes.includes('data-app-version="'+APP_VERSION+'"'));
fs.mkdirSync(dir,{recursive:true});
assert.ok(!fs.lstatSync(dir).isSymbolicLink());
for(const file of fs.readdirSync(dir)){
  assert.equal(file,'index.html','Unexpected candidate file');
  assert.ok(fs.lstatSync(path.join(dir,file)).isFile());
}
fs.writeFileSync(path.join(dir,'index.html'),bytes);
const sha=createHash('sha256').update(fs.readFileSync(path.join(dir,'index.html'))).digest('hex');
fs.writeFileSync(path.join(root,name+'.sha256'),sha+'  '+name+'/index.html\n');
console.log(name+'/index.html',bytes.length,'bytes',sha);

