import {randomUUID} from 'node:crypto';
import {mkdir,writeFile,realpath} from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';
import {models as m} from '../Models/index.js';
import {fail} from '../domain/inventory.js';
export async function storeImage(root,ownerId,buffer){
 try{
  const image=sharp(buffer,{limitInputPixels:50_000_000}),meta=await image.metadata();
  if(!['jpeg','png','webp'].includes(meta.format))fail('JPEG, PNG veya WebP fotoğraf seçin.');
  const data=await image.rotate().toFormat(meta.format).toBuffer(),id=randomUUID(),key=`${ownerId}/${id}.${meta.format}`;
  await mkdir(path.join(root,ownerId),{recursive:true});await writeFile(path.join(root,key),data,{flag:'wx'});
  return (await m.Media.create({id,ownerId,key,mime:'image/'+meta.format})).toObject();
 }catch(error){if(error.status)throw error;fail('Görüntü okunamadı veya 50 megapiksel sınırını aşıyor.')}
}
export async function safeFile(root,key){const base=await realpath(root),file=await realpath(path.resolve(root,key));if(!file.startsWith(base+path.sep))fail('Dosya yolu geçersiz.',404);return file}
export async function registerCrop(ownerId,key){return m.Media.findOneAndUpdate({ownerId,key},{$setOnInsert:{id:randomUUID(),mime:'image/jpeg'}},{upsert:true,new:true}).lean()}
