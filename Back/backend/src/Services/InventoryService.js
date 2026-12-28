import {randomUUID} from 'node:crypto';
import {models as m} from '../Models/index.js';
import {emptyState,fail} from '../domain/inventory.js';
export async function getInventory(ownerId){
 const l=await m.Library.findOneAndUpdate({ownerId},{$setOnInsert:{id:randomUUID(),revision:0,appliedScans:[]}},{upsert:true,new:true}).lean();
 if(!l.snapshotId)return emptyState();const snapshot=await m.Snapshot.findOne({id:l.snapshotId,ownerId}).lean();if(!snapshot)fail('Envanter sürümü okunamadı.',503,'STORAGE_ERROR');return snapshot.data;
}
export async function commitInventory(ownerId,baseRevision,nextState,scanId=null){
 if(!Number.isInteger(baseRevision)||baseRevision<0)fail('Envanter sürümü gerekli.');
 const current=await m.Library.findOne({ownerId}).lean();if(scanId&&current?.appliedScans.includes(scanId))return getInventory(ownerId);
 const data={...nextState,revision:baseRevision+1},id=randomUUID();await m.Snapshot.create({id,ownerId,data,scanId});
 const update={$set:{snapshotId:id,revision:baseRevision+1},$addToSet:{committedSnapshots:{$each:[...(current?.snapshotId?[current.snapshotId]:[]),id]}}};if(scanId)update.$addToSet.appliedScans=scanId;
 const result=await m.Library.updateOne({ownerId,revision:baseRevision},update);
 if(!result.modifiedCount){await m.Snapshot.deleteOne({id,ownerId});if(scanId&&(await m.Library.findOne({ownerId,appliedScans:scanId})))return getInventory(ownerId);fail('Kitaplığın başka bir işlemle değişti. Sayfayı yenileyip yeniden incele.',409,'STALE_REVISION')}
 return data;
}
export async function committedSnapshots(ownerId,filter={}){const l=await m.Library.findOne({ownerId}).lean();return m.Snapshot.find({...filter,ownerId,id:{$in:[...(l?.committedSnapshots||[]),...(l?.snapshotId?[l.snapshotId]:[])]}}).sort({createdAt:-1}).lean()}
export async function getBookHistory(ownerId,bookId){const state=await getInventory(ownerId);if(!state.books.some(b=>b.id===bookId))fail('Kitap bulunamadı.',404);const snapshots=await committedSnapshots(ownerId,{'data.changes.bookId':bookId}),changes=snapshots.flatMap(s=>s.data.changes.filter(c=>c.bookId===bookId));return [...new Map(changes.map(c=>[c.id,c])).values()]}
