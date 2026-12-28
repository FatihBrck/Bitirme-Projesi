import {randomUUID,createHash} from 'node:crypto';
import {models as m} from '../Models/index.js';
import {getInventory,commitInventory,committedSnapshots} from './InventoryService.js';
import {applyScan,fail} from '../domain/inventory.js';
import {aiCall} from './AiService.js';
import {enrichObservations} from './MetadataService.js';
export async function ownScan(ownerId,id){const s=await m.ScanSession.findOne({id,ownerId}).lean();if(!s)fail('Tarama bulunamadı.',404);return s}
export async function scanDetail(ownerId,id){const scan=await ownScan(ownerId,id),library=await m.Library.findOne({ownerId}).lean(),snapshot=(await committedSnapshots(ownerId,{scanId:id}))[0];return {...scan,status:library?.appliedScans.includes(id)?'applied':scan.status,resultChanges:library?.appliedScans.includes(id)?snapshot?.data.changes||[]:[],jobs:await m.ScanJob.find({id:{$in:scan.jobIds},scanId:id,ownerId}).sort({createdAt:1}).lean()}}
export async function acceptPhoto(ownerId,id,shelfId,imageKey){
 await ownScan(ownerId,id);const job=await m.ScanJob.create({id:randomUUID(),ownerId,scanId:id,shelfId,imageKey,status:'staging'});
 const accepted=await m.ScanSession.updateOne({id,ownerId,status:'draft'},{$push:{jobIds:job.id}});
 if(!accepted.modifiedCount){await job.deleteOne();fail('Karşılaştırma başlamış. Fotoğraf eklenmedi.',409)}
 job.status='queued';await job.save();return job;
}
export async function removePhoto(ownerId,id,jobId){
 await ownScan(ownerId,id);const job=await m.ScanJob.findOne({id:jobId,scanId:id,ownerId});if(!job)fail('Fotoğraf bulunamadı.',404);if(job.status==='processing')fail('İşlem tamamlandıktan sonra kaldırın.',409);
 const removed=await m.ScanSession.updateOne({id,ownerId,status:'draft',jobIds:jobId},{$pull:{jobIds:jobId}});if(!removed.modifiedCount)fail('Karşılaştırma başlamış. Fotoğraf kaldırılamadı.',409);await job.deleteOne();
}
export async function cancelScan(ownerId,id){await ownScan(ownerId,id);const r=await m.ScanSession.updateOne({id,ownerId,$or:[{status:{$in:['draft','review']}},{status:'comparing',compareUntil:{$lt:new Date()}}]},{$set:{status:'cancelled'}});if(!r.modifiedCount)fail('İşlem sürüyor veya tarama uygulanmış; iptal edilemez.',409)}
// Kitaplık değişince okunan fotoğraflar geçerli kalır; yalnızca eşleştirme güncel kitaplıkla yenilenir.
export async function refreshScan(ownerId,id){
 const scan=await ownScan(ownerId,id),state=await getInventory(ownerId),library=await m.Library.findOne({ownerId}).lean();
 if(library.appliedScans.includes(id)||scan.baseRevision===state.revision)return scanDetail(ownerId,id);
 const removed=(await m.ScanJob.find({scanId:id,ownerId}).lean()).filter(job=>!state.shelves.some(shelf=>shelf.id===job.shelfId)).map(job=>job.id);
 const refreshed=await m.ScanSession.updateOne({id,ownerId,baseRevision:scan.baseRevision,$or:[{status:{$in:['draft','review']}},{status:'applying',applyUntil:{$lt:new Date()}}]},
  {$set:{status:'draft',baseRevision:state.revision},$unset:{review:1,applyToken:1,applyUntil:1,applyPayload:1},$pull:{jobIds:{$in:removed}}});
 if(!refreshed.modifiedCount)fail('Tarama şu anda yenilenemiyor. Durumunu yenileyip yeniden dene.',409);
 await m.ScanJob.deleteMany({id:{$in:removed},scanId:id,ownerId});return scanDetail(ownerId,id);
}
export async function createScan(ownerId,baseRevision){const state=await getInventory(ownerId);if(baseRevision!==state.revision)fail('Kitaplığını yenileyin.',409,'STALE_REVISION');return (await m.ScanSession.create({id:randomUUID(),ownerId,baseRevision})).toObject()}
export async function compareScan(ownerId,id,match=payload=>aiCall('/match',payload),enrich){
 const token=randomUUID(),scan=await m.ScanSession.findOneAndUpdate({id,ownerId,$or:[{status:'draft'},{status:'comparing',compareUntil:{$lt:new Date()}}]},{$set:{status:'comparing',compareToken:token,compareUntil:new Date(Date.now()+90000)}},{new:true}).lean();if(!scan){await ownScan(ownerId,id);fail('Karşılaştırma sürüyor. Kesilen işlem 90 saniye sonra yeniden denenebilir.',409)}
 const heartbeat=setInterval(()=>m.ScanSession.updateOne({id,ownerId,status:'comparing',compareToken:token},{$set:{compareUntil:new Date(Date.now()+90000)}}).catch(()=>{}),20000);
 try{
  const state=await getInventory(ownerId);if(state.revision!==scan.baseRevision)fail('Kitaplık değişmiş. Yeni tarama başlatın.',409,'STALE_REVISION');
  const jobs=await m.ScanJob.find({id:{$in:scan.jobIds},scanId:id,ownerId}).lean();if(!jobs.length||jobs.length!==scan.jobIds.length||jobs.some(j=>j.status!=='done'))fail('Bütün fotoğrafların işlenmesini bekleyin; hatalı fotoğrafları tekrar deneyin veya çıkarın.',409);
  const observations=jobs.flatMap(j=>j.observations.map(o=>({...o,shelfId:j.shelfId}))),references=await Promise.all(state.books.map(async b=>({...b,cropKey:b.cropMediaId?(await m.Media.findOne({id:b.cropMediaId,ownerId}).lean())?.key:null})));
  const result=observations.length&&references.length?await match({references,observations}):{matches:[]};
  const shelfIds=jobs.map(j=>j.shelfId);
  const enriched=await enrichObservations(state,observations,enrich);
  const review={id:randomUUID(),observations:enriched,shelfIds,matches:result.matches.map(x=>{const b=state.books.find(b=>b.id===x.bookId);return {...x,unscannedSource:!!b&&!shelfIds.includes(b.location.shelfId)&&b.status!=='missing'}})};
  const saved=await m.ScanSession.updateOne({id,ownerId,status:'comparing',compareToken:token},{$set:{status:'review',review},$unset:{compareToken:1,compareUntil:1}});if(!saved.modifiedCount)fail('Karşılaştırma yenilendi; güncel taramayı açın.',409);return scanDetail(ownerId,id);
 }catch(e){await m.ScanSession.updateOne({id,ownerId,status:'comparing',compareToken:token},{$set:{status:'draft'},$unset:{compareToken:1,compareUntil:1}});throw e}finally{clearInterval(heartbeat)}
}
export async function applyReview(ownerId,id,body){
 const scan=await ownScan(ownerId,id),state=await getInventory(ownerId),lib=await m.Library.findOne({ownerId}).lean();
 if(lib.appliedScans.includes(id))return state;
 const recovering=scan.status==='applying';if(!recovering&&scan.status!=='review')fail('Önce tarama sonuçlarını inceleyin.',409);
 const payload=recovering?scan.applyPayload:body;
 if(payload?.baseRevision!==scan.baseRevision||state.revision!==scan.baseRevision)fail('Envanter değişmiş. Yeni tarama gerekli.',409,'STALE_REVISION');
 const token=randomUUID(),claimed=await m.ScanSession.findOneAndUpdate({id,ownerId,...(recovering?{status:'applying',applyUntil:{$lt:new Date()}}:{status:'review'})},{$set:{status:'applying',applyToken:token,applyUntil:new Date(Date.now()+90000),...(!recovering?{applyPayload:payload}:{})}},{new:true});
 if(!claimed)fail('Kaydetme sürüyor; kesildiyse 90 saniye sonra yeniden deneyin.',409);
 try{const next=applyScan(state,{...scan.review,decisions:payload.decisions,confirmedEmptyShelfIds:payload.confirmedEmptyShelfIds});const saved=await commitInventory(ownerId,scan.baseRevision,next,id);await m.ScanSession.updateOne({id,ownerId,applyToken:token},{$set:{status:'applied'},$unset:{applyToken:1,applyUntil:1}});return saved}
 catch(e){await m.ScanSession.updateOne({id,ownerId,applyToken:token},{$set:{status:'review'},$unset:{applyToken:1,applyUntil:1}});throw e}
}
export async function importReference(ownerId,body,crops={}){
 const state=await getInventory(ownerId);if(!state.shelves.some(s=>s.id===body.shelfId))fail('Raf bulunamadı.',404);
 const slots=body.reference?.slots;if(!Array.isArray(slots)||!slots.length||slots.length>1000)fail('Geçerli referans JSON gerekli.');
 const hash=createHash('sha256').update(JSON.stringify({shelfId:body.shelfId,slots})).digest('hex');
 if(await m.ScanSession.findOne({ownerId,importHash:hash,status:{$ne:'cancelled'}}))fail('Bu referans zaten içe aktarıldı; mevcut taramayı inceleyin.',409,'DUPLICATE_IMPORT');
 const scan=await createScan(ownerId,body.baseRevision);await m.ScanSession.updateOne({id:scan.id},{$set:{importHash:hash}});
 const job=await m.ScanJob.create({id:randomUUID(),ownerId,scanId:scan.id,shelfId:body.shelfId,status:'done',observations:[...slots].sort((a,b)=>a.order_index-b.order_index).map((s,i)=>{const media=crops[String(s.slot_crop_file||'').split(/[\\/]/).at(-1)]||crops[s.slot_name+'.jpg'];return {id:randomUUID(),position:i+1,ocrText:String(s.text||'').slice(0,2000),source:'import',ocrConfidence:Number(s.ocr_conf)||0,cropKey:media?.key,cropMediaId:media?.id}})});await m.ScanSession.updateOne({id:scan.id},{$set:{jobIds:[job.id]}});
 return compareScan(ownerId,scan.id);
}
