import {aiCall} from './AiService.js';
import {fail} from '../domain/inventory.js';

const MODEL='gpt-6-luna';
const limits={title:160,author:100,genre:80};
const fallback=(observation,status)=>({title:observation.ocrText||'',author:null,genre:null,model:MODEL,status,isDone:false});

function validatedSuggestions(result,observations){
 const rows=result?.suggestions;
 if(!Array.isArray(rows)||rows.length!==observations.length)throw Error('Invalid response');
 const expected=new Map(observations.map(o=>[o.id,o])),seen=new Set(),byId=new Map();
 for(const row of rows){
  if(!row||!expected.has(row.observationId)||seen.has(row.observationId)||row.model!==MODEL||typeof row.isDone!=='boolean'||!['suggested','unavailable','invalid_response'].includes(row.status))throw Error('Invalid response');
  seen.add(row.observationId);
  if(!row.isDone||row.status!=='suggested'){
   byId.set(row.observationId,fallback(expected.get(row.observationId),row.status));
   continue;
  }
  const suggestion={model:MODEL,status:row.status,isDone:true};
  for(const [field,max]of Object.entries(limits)){
   const value=row[field];
   if(value!==null&&(typeof value!=='string'||value.length>max))throw Error('Invalid response');
   suggestion[field]=row.status==='suggested'&&value!==null?(value.trim()||null):null;
  }
  byId.set(row.observationId,Object.keys(limits).every(field=>suggestion[field])?suggestion:fallback(expected.get(row.observationId),row.status));
 }
 return byId;
}

export async function enrichObservations(state,observations,enrich=payload=>aiCall('/enrich',payload,{timeoutMs:60000})){
 const groups=new Map(),metadata=new Map();
 for(const o of observations){
  const shelf=state.shelves.find(s=>s.id===o.shelfId);
  if(!shelf||metadata.has(o.id))fail('Tespit kimliği veya raf geçersiz.');
  metadata.set(o.id,fallback(o,'unavailable'));
  if(!groups.has(shelf.bookcaseId))groups.set(shelf.bookcaseId,[]);
  groups.get(shelf.bookcaseId).push(o);
 }
 // Sequential requests bound provider concurrency and never mix bookcase contexts.
 for(const [bookcaseId,rows]of groups){
  let result;
  try{result=await enrich({bookcaseId,observations:rows.map(o=>({id:o.id,ocrText:String(o.ocrText||'').slice(0,2000)}))})}
  catch{continue}
  try{
   for(const [id,suggestion]of validatedSuggestions(result,rows))metadata.set(id,suggestion);
  }catch{for(const o of rows)metadata.set(o.id,fallback(o,'invalid_response'))}
 }
 return observations.map(o=>({...o,metadataSuggestion:metadata.get(o.id)}));
}
