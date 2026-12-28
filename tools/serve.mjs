// 本地预览服务，只允许游戏文件。入口与子资源都验证内容标识，即便修改时间相同也能更新。
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const types={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.webp':'image/webp','.mp3':'audio/mpeg'};
const server=http.createServer((req,res)=>{
  const send=(status,body)=>{res.writeHead(status);res.end(body);};
  if (!['GET','HEAD'].includes(req.method))return send(405,'Read only');
  let rel;
  try {rel=decodeURIComponent(new URL(req.url,'http://127.0.0.1/').pathname).slice(1)||'index.html';}
  catch {return send(400,'Bad URL');}
  if(!/^(?:index\.html|星途军团-V5\.1\.1\.html|css\/style\.css|src\/[\w-]+\.js|assets\/[\w-]+\.(?:webp|mp3))$/.test(rel))return send(404,'Not found');
  fs.readFile(path.join(root,rel),(err,buf)=>{
    if(err)return send(404,'Not found');
    const tag='"'+createHash('sha256').update(buf).digest('hex')+'"';
    res.setHeader('Cache-Control','no-cache, must-revalidate');
    res.setHeader('ETag',tag);
    res.setHeader('Content-Type',types[path.extname(rel)]);
    res.setHeader('X-Content-Type-Options','nosniff');
    if(req.headers['if-none-match']===tag)return send(304);
    res.setHeader('Content-Length',buf.byteLength);
    send(200,req.method==='GET'?buf:undefined);
  });
});
server.on('listening',()=>console.log('星途军团 V5.1.1  http://127.0.0.1:'+server.address().port+'/   Ctrl+C 关闭'));
server.on('error',err=>{if(err.code==='EADDRINUSE')server.listen(0,'127.0.0.1');else throw err;});
server.listen(8785,'127.0.0.1');
