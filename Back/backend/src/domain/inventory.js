import {randomUUID} from 'node:crypto';
export function fail(message,status=422,code='INVALID_INPUT'){throw Object.assign(new Error(message),{status,code})}
export function normalizeText(s=''){return String(s).toLocaleLowerCase('tr').normalize('NFKD').replace(/[\u0300-\u036f]/g,'').replace(/ı/g,'i').replace(/ş/g,'s').replace(/[^a-z0-9]+/g,' ').trim()}
export const emptyState=()=>({revision:0,bookcases:[],shelves:[],books:[],changes:[]});
export function name(s,max=160){if(typeof s!=='string'||!s.trim()||s.length>max)fail('Geçerli bir ad girin.');return s.trim()}
function find(rows,id){const row=rows.find(x=>x.id===id);if(!row)fail('Kayıt bulunamadı.',404,'NOT_FOUND');return row}
function metadataDone(book,decision,observation){
 if(decision.isDone!==undefined){if(typeof decision.isDone!=='boolean')fail('Kitap bilgisi onayı geçersiz.');return decision.isDone}
 const fields=['title','author','genre'],values=Object.fromEntries(fields.map(key=>[key,decision[key]??book?.[key]??'']));
 if(book?.isDone===true&&fields.every(key=>values[key]===(book[key]||'')))return true;
 const suggestion=observation.metadataSuggestion;
 return suggestion?.isDone===true&&fields.every(key=>typeof suggestion[key]==='string'&&suggestion[key].trim()&&values[key]===suggestion[key]);
}
function reindex(s,shelfId){s.books.filter(b=>b.status==='present'&&b.location.shelfId===shelfId).sort((a,b)=>a.location.position-b.location.position).forEach((b,i)=>b.location.position=i+1)}
export function applyCommand(state,c){
 const s=structuredClone(state),now=new Date().toISOString();
 if(c.type==='addBookcase'){
  if(!Array.isArray(c.shelves)||!c.shelves.length)fail('En az bir raf ekleyin.');
  const id=c.id||randomUUID();s.bookcases.push({id,name:name(c.name,60),label:String(c.label||'').slice(0,120)});
  for(const [i,r] of c.shelves.entries())s.shelves.push({id:r.id||randomUUID(),bookcaseId:id,name:name(r.name,60),order:i+1,status:'pending',lastSeenAt:null});
 }else if(c.type==='renameBookcase')find(s.bookcases,c.id).name=name(c.name,60);
 else if(c.type==='removeBookcase'){
  const bookcase=find(s.bookcases,c.id);
  const shelfIds=new Set(s.shelves.filter(shelf=>shelf.bookcaseId===bookcase.id).map(shelf=>shelf.id));
  s.bookcases=s.bookcases.filter(item=>item.id!==bookcase.id);
  s.shelves=s.shelves.filter(shelf=>!shelfIds.has(shelf.id));
  s.books=s.books.filter(book=>!shelfIds.has(book.location.shelfId));
 }
 else if(c.type==='addShelf'){find(s.bookcases,c.bookcaseId);s.shelves.push({id:c.id||randomUUID(),bookcaseId:c.bookcaseId,name:name(c.name,60),order:s.shelves.filter(r=>r.bookcaseId===c.bookcaseId).length+1,status:'pending',lastSeenAt:null})}
 else if(c.type==='addBook'){
  const shelf=find(s.shelves,c.shelfId);s.books.push({id:c.id||randomUUID(),title:name(c.title),author:String(c.author||'').slice(0,100),genre:String(c.genre||'').slice(0,80),isDone:true,ocrText:'',source:'manual',status:'present',location:{bookcaseId:shelf.bookcaseId,shelfId:shelf.id,position:s.books.filter(b=>b.status==='present'&&b.location.shelfId===shelf.id).length+1},lastSeenAt:null,createdAt:now});
 }else if(c.type==='editBook'){const b=find(s.books,c.id);b.title=name(c.title);b.author=String(c.author||'').slice(0,100);if(c.genre!==undefined)b.genre=String(c.genre||'').slice(0,80);b.userEdited=true;b.isDone=true}
 else if(c.type==='removeBook'){const b=find(s.books,c.id);s.books=s.books.filter(x=>x.id!==b.id);reindex(s,b.location.shelfId)}
 else if(c.type==='reorderBooks'){
  find(s.shelves,c.shelfId);const books=s.books.filter(b=>b.status==='present'&&b.location.shelfId===c.shelfId);
  if(!Array.isArray(c.ids)||new Set(c.ids).size!==books.length||c.ids.length!==books.length||c.ids.some(id=>!books.some(b=>b.id===id)))fail('Kitap sırası geçersiz.');
  c.ids.forEach((id,i)=>find(books,id).location.position=i+1);
 }else fail('Bilinmeyen işlem.');
 return s;
}
export function applyScan(state,{shelfIds,observations,decisions,confirmedEmptyShelfIds=[]}){
 const s=structuredClone(state),now=new Date().toISOString();s.changes=[];
 if(!Array.isArray(shelfIds)||!shelfIds.length||!Array.isArray(observations)||!Array.isArray(decisions)||observations.length!==decisions.length)fail('Tarama kararları eksik.');
 for(const id of shelfIds){find(s.shelves,id);if(!observations.some(o=>o.shelfId===id)&&!confirmedEmptyShelfIds.includes(id))fail('Boş rafı ayrıca onaylayın.')}
 const seen=new Set(),used=new Set();
 for(const o of observations){
  if(seen.has(o.id)||!shelfIds.includes(o.shelfId))fail('Tespit kimliği geçersiz.');seen.add(o.id);
  const choices=decisions.filter(d=>d.observationId===o.id);if(choices.length!==1)fail('Her kitap için bir karar seçin.');const d=choices[0],shelf=find(s.shelves,o.shelfId);
  let b=d.bookId?find(s.books,d.bookId):null;
  if(b&&used.has(b.id))fail('Aynı kitap iki kez eşleştirilemez.');
  if(b&&!shelfIds.includes(b.location.shelfId)&&b.status!=='missing'&&!d.confirmUnscanned)fail('Taranmayan raftaki kitabın taşınmasını ayrıca onaylayın.');
  const wasMissing=b?.status==='missing',previous=b?structuredClone(b.location):null,location={bookcaseId:shelf.bookcaseId,shelfId:shelf.id,position:o.position};
  const isDone=metadataDone(b,d,o);
  if(!Number.isInteger(location.position)||location.position<1)fail('Kitap sırası geçersiz.');
  if(!b){b={id:randomUUID(),title:name(d.title||o.ocrText||'Adı okunamadı'),author:String(d.author||'').slice(0,100),genre:String(d.genre||'').slice(0,80),source:o.source||'photo',createdAt:now};s.books.push(b)}
  else{if(d.title!==undefined&&d.title!==b.title){b.title=name(d.title);b.userEdited=true}if(d.author!==undefined)b.author=String(d.author||'').slice(0,100);if(d.genre!==undefined)b.genre=String(d.genre||'').slice(0,80)}
  const samePlace=!!previous&&JSON.stringify(previous)===JSON.stringify(location),type=!previous?'new':wasMissing?'found':samePlace?'same':'moved';
  Object.assign(b,{location,status:'present',isDone,ocrText:o.ocrText||'',ocrConfidence:o.ocrConfidence||0,cropMediaId:o.cropMediaId||b.cropMediaId,lastSeenAt:now});used.add(b.id);
  if(type!=='same')s.changes.push({id:randomUUID(),bookId:b.id,title:b.title,type,previous:samePlace?null:previous,location,at:now});
 }
 for(const b of s.books)if(shelfIds.includes(b.location.shelfId)&&!used.has(b.id)&&b.status==='present'){b.status='missing';s.changes.push({id:randomUUID(),bookId:b.id,title:b.title,type:'missing',previous:structuredClone(b.location),location:null,at:now})}
 for(const id of new Set([...shelfIds,...state.books.filter(b=>used.has(b.id)).map(b=>b.location.shelfId)]))reindex(s,id);
 for(const id of shelfIds){const shelf=find(s.shelves,id);shelf.status='ready';shelf.lastSeenAt=now}
 return s;
}
