import 'dotenv/config';
import mongoose from 'mongoose';
import {randomUUID} from 'node:crypto';
import {pathToFileURL} from 'node:url';
import {models as m} from './Models/index.js';
import {aiCall} from './Services/AiService.js';
import {registerCrop} from './Services/MediaService.js';
export async function runOnce({ai=payload=>aiCall('/analyze',payload)}={}){
 const now=new Date();await m.ScanJob.updateMany({status:'processing',leaseUntil:{$lt:now},attempts:{$gte:3}},{$set:{status:'failed',error:'İşlem kesildi. Yeniden deneyebilirsiniz.'}});
 const token=randomUUID(),job=await m.ScanJob.findOneAndUpdate({attempts:{$lt:3},$or:[{status:'queued'},{status:'staging',createdAt:{$lt:new Date(Date.now()-30000)}},{status:'processing',leaseUntil:{$lt:now}}]},{$set:{status:'processing',leaseToken:token,leaseUntil:new Date(Date.now()+90000)},$inc:{attempts:1}},{new:true,sort:{createdAt:1}}).lean();
 if(!job)return false;
 const heartbeat=setInterval(()=>m.ScanJob.updateOne({id:job.id,leaseToken:token,status:'processing'},{$set:{leaseUntil:new Date(Date.now()+90000)}}).catch(console.error),20000);
 try{
  const scan=await m.ScanSession.findOne({id:job.scanId,ownerId:job.ownerId}).lean();if(scan&&!scan.jobIds.includes(job.id)){await m.ScanJob.deleteOne({id:job.id,leaseToken:token});return true}if(!scan||scan.status==='cancelled'){await m.ScanJob.updateOne({id:job.id,leaseToken:token},{$set:{status:'failed',error:'Tarama iptal edildi.'}});return true}
  const result=await ai({jobId:job.id,imageKey:job.imageKey,outputPrefix:`${job.ownerId}/jobs/${job.id}`});
  const observations=await Promise.all(result.observations.map(async o=>({...o,cropMediaId:o.cropKey?(await registerCrop(job.ownerId,o.cropKey)).id:null})));
  await m.ScanJob.updateOne({id:job.id,leaseToken:token,status:'processing'},{$set:{status:'done',observations,error:''},$unset:{leaseToken:1,leaseUntil:1}});
 }catch(e){await m.ScanJob.updateOne({id:job.id,leaseToken:token},{$set:{status:job.attempts>=3?'failed':'queued',error:String(e.message).slice(0,1000)},$unset:{leaseToken:1,leaseUntil:1}})}finally{clearInterval(heartbeat)}return true;
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 await mongoose.connect(process.env.MONGO_URI||'mongodb://127.0.0.1:27017/raf');console.log('Raf worker hazır.');
 while(true){try{await runOnce()}catch(e){console.error(e.message)}await new Promise(resolve=>setTimeout(resolve,1500))}
}
