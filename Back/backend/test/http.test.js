import assert from 'node:assert/strict';
import http from 'node:http';
import test from 'node:test';
import {createApp} from '../src/app.js';
import {aiCall} from '../src/Services/AiService.js';

async function listen(t,handler){
 const server=http.createServer(handler).listen(0,'127.0.0.1');t.after(()=>server.close());
 await new Promise(resolve=>server.once('listening',resolve));return 'http://127.0.0.1:'+server.address().port;
}

test('both loopback names of the app origin are accepted, other origins are not',async t=>{
 process.env.APP_ORIGIN='http://127.0.0.1:3100';t.after(()=>{delete process.env.APP_ORIGIN});
 const url=await listen(t,createApp());
 const status=async origin=>(await fetch(url+'/api/auth/register',{method:'POST',headers:{origin,'Content-Type':'application/json'},body:'{}'})).status;
 assert.equal(await status('http://127.0.0.1:3100'),422);
 assert.equal(await status('http://localhost:3100'),422);
 assert.equal(await status('http://localhost:9999'),403);
 assert.equal(await status('https://example.com'),403);
 assert.equal(await status('null'),403);
});

test('session checks do not use up the sign-in limit',async t=>{
 const url=await listen(t,createApp());
 for(let i=0;i<101;i++)assert.equal((await fetch(url+'/api/auth/me')).status,401);
 assert.equal((await fetch(url+'/api/auth/register',{method:'POST',headers:{'Content-Type':'application/json'},body:'{}'})).status,422);
});

test('sign-in attempts stay limited',async t=>{
 const url=await listen(t,createApp());
 const attempt=()=>fetch(url+'/api/auth/register',{method:'POST',headers:{'Content-Type':'application/json'},body:'{}'});
 for(let i=0;i<100;i++)assert.equal((await attempt()).status,422);
 assert.equal((await attempt()).status,429);
});

test('model calls send JSON, surface errors and time out',async t=>{
 process.env.AI_SERVICE_URL=await listen(t,(req,res)=>{
  let body='';req.on('data',chunk=>{body+=chunk}).on('end',()=>{
   if(req.url==='/slow')return;
   if(req.url==='/bad')return res.writeHead(422).end(JSON.stringify({detail:'Geçersiz'}));
   res.end(body);
  });
 });
 t.after(()=>{delete process.env.AI_SERVICE_URL});
 assert.deepEqual(await aiCall('/echo',{metin:'Çalıkuşu'}),{metin:'Çalıkuşu'});
 await assert.rejects(aiCall('/bad',{}),/Geçersiz/);
 await assert.rejects(aiCall('/slow',{},{timeoutMs:50}),/timeout/);
});
