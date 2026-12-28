import http from 'node:http';
import https from 'node:https';
const base=()=>process.env.AI_SERVICE_URL||'http://127.0.0.1:8100';
// fetch yanıt başlığını en fazla 300 saniye bekler ve bu sınır yalnızca ek paketle değişir.
// Kalabalık bir rafın analizi daha uzun sürebildiği için http modülü kullanılır.
function post(url,body,signal){
 return new Promise((resolve,reject)=>{
  const req=(url.protocol==='https:'?https:http).request(url,{method:'POST',agent:false,signal,headers:{'Content-Type':'application/json','Content-Length':Buffer.byteLength(body)}},res=>{
   const chunks=[];res.on('data',chunk=>chunks.push(chunk)).on('error',reject).on('end',()=>resolve({ok:res.statusCode>=200&&res.statusCode<300,text:Buffer.concat(chunks).toString('utf8')}));
  });
  req.on('error',reject).end(body);
 });
}
export async function aiCall(route,payload,{timeoutMs=1_800_000}={}){
 const signal=AbortSignal.timeout(timeoutMs);let response;
 try{response=await post(new URL(base()+route),JSON.stringify(payload),signal)}catch(e){throw signal.aborted?new Error('Model servisi timeout: işlem zamanında tamamlanmadı.'):e}
 const data=JSON.parse(response.text);if(!response.ok)throw new Error(typeof data.detail==='string'?data.detail:'Model servisi işlemi tamamlayamadı.');return data;
}
