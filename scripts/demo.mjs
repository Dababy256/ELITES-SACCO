// Local demonstration, synthetic accounts only. No JSONBin or Cloudflare credentials used.
import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
import {fixture,member,code} from '../tests/fixture.mjs';
import edge from '../worker/index.mjs';

export async function demo(port=0) {
  const f=await fixture();
  const memberCode='b'.repeat(48);
  const {digest}=await import('../worker/index.mjs');
  await f.storage.put('keys',{[member]:await digest(memberCode)});
  f.env.LEDGER={get:()=>f.worker,idFromName:n=>n};
  const server=createServer(async(req,res)=>{
    try{
      if(req.headers.host!==new URL(f.env.APP_ORIGIN).host) {res.writeHead(403).end();return;}
      req.url=req.url.split('?')[0];
      if(req.url==='/v1'){
        const chunks=[];for await (const c of req)chunks.push(c);
        const request=new Request(f.env.APP_ORIGIN+'/v1',{method:req.method,headers:req.headers,body:Buffer.concat(chunks)});
        const reply=await edge.fetch(request,f.env);
        res.writeHead(reply.status,Object.fromEntries(reply.headers));res.end(await reply.text());return;
      }
      if(!['/','/index.html','/portal.js','/config.js','/identity.js','/reports.js','/report-data.js','/design.js','/design.css','/reports.css','/icons.js','/zip.js'].includes(req.url)) {res.writeHead(404).end();return;}
      const js=req.url.endsWith('.js');
      let file=await readFile(new URL('..'+(req.url==='/'?'/index.html':req.url),import.meta.url),'utf8');
      if(req.url==='/config.js')file='const WORKER_ORIGIN="";';
      if(!js)file=file.replace(/<link href="https:.*?>/g,'').replace('Private member portal','Practice mode · synthetic records only');
      res.writeHead(200,{'Content-Type':(js?'text/javascript':req.url.endsWith('.css')?'text/css':'text/html')+'; charset=utf-8','Cache-Control':'no-store'});res.end(file);
    }catch {res.writeHead(500).end();}
  });
  await new Promise(resolve=>server.listen(port,'127.0.0.1',resolve));
  f.env.APP_ORIGIN='http://127.0.0.1:'+server.address().port;
  return {server,f,memberCode,url:f.env.APP_ORIGIN,code};
}
if(process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href) {
  const d=await demo(8788);
  console.log('Synthetic records, erased on exit. No live connection.',d.url,'\nChair:',d.code,'\nMember:',d.memberCode);
}
