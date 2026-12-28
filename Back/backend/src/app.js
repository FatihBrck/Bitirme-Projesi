import express from 'express';
import cookieParser from 'cookie-parser';
import rateLimit from 'express-rate-limit';
import bcrypt from 'bcryptjs';
import multer from 'multer';
import path from 'node:path';
import {randomUUID,randomBytes,createHash,timingSafeEqual} from 'node:crypto';
import {models as m} from './Models/index.js';
import {applyCommand,normalizeText,fail,name} from './domain/inventory.js';
import {getInventory,commitInventory,getBookHistory} from './Services/InventoryService.js';
import {storeImage,safeFile} from './Services/MediaService.js';
import {createScan,ownScan,scanDetail,compareScan,applyReview,importReference,acceptPhoto,removePhoto,cancelScan,refreshScan} from './Services/ScanService.js';
// Yerel uygulama hem 127.0.0.1 hem localhost adıyla açılabilir.
function allowedOrigins(){
 const url=new URL(process.env.APP_ORIGIN||'http://localhost:5173'),origins=new Set([url.origin]);
 if(['localhost','127.0.0.1'].includes(url.hostname))for(const host of ['localhost','127.0.0.1']){url.hostname=host;origins.add(url.origin)}
 return origins;
}
const hash=s=>createHash('sha256').update(s).digest('hex');
export function createApp({mediaRoot=process.env.MEDIA_ROOT||path.resolve('data/media')}={}){
 const app=express(),origins=allowedOrigins();app.disable('x-powered-by');app.use(express.json({limit:'2mb'}),cookieParser());
 app.use((req,res,next)=>{res.set({'X-Content-Type-Options':'nosniff','Referrer-Policy':'same-origin'});if(!['GET','HEAD','OPTIONS'].includes(req.method)&&(req.headers.origin&&!origins.has(req.headers.origin)||req.headers['sec-fetch-site']==='cross-site'))return res.status(403).json({error:{code:'ORIGIN',message:'İstek kaynağına izin verilmiyor.'}});next()});
 app.get('/api/health',(_,res)=>res.json({status:'ok'}));
 const auth=express.Router();auth.post(['/register','/login'],rateLimit({windowMs:15*60*1000,limit:100,standardHeaders:true,legacyHeaders:false}));
 async function session(user,res){const token=randomBytes(32).toString('hex'),csrfToken=randomBytes(24).toString('hex');await m.Session.create({id:randomUUID(),ownerId:user.id,tokenHash:hash(token),csrfToken,expiresAt:new Date(Date.now()+7*86400000)});res.cookie('raf_session',token,{httpOnly:true,sameSite:'lax',secure:process.env.NODE_ENV==='production',maxAge:7*86400000,path:'/'});return {user:{id:user.id,name:user.name,email:user.email},csrfToken}}
 auth.post('/register',async(req,res)=>{const email=String(req.body.email||'').trim().toLowerCase();if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)||email.length>254||typeof req.body.password!=='string'||req.body.password.length<10||Buffer.byteLength(req.body.password)>72)fail('Geçerli e-posta ve 10–72 bayt uzunluğunda parola girin.');const user=await m.User.create({id:randomUUID(),name:name(req.body.name,80),email,passwordHash:await bcrypt.hash(req.body.password,12)});await getInventory(user.id);res.status(201).json(await session(user,res))});
 auth.post('/login',async(req,res)=>{const user=await m.User.findOne({email:String(req.body.email||'').trim().toLowerCase()});if(!user||typeof req.body.password!=='string'||!await bcrypt.compare(req.body.password,user.passwordHash))fail('E-posta veya parola hatalı.',401,'INVALID_CREDENTIALS');res.json(await session(user,res))});app.use('/api/auth',auth);
 app.use('/api',async(req,res,next)=>{const token=req.cookies.raf_session;if(!token||typeof token!=='string')fail('Giriş yapın.',401,'UNAUTHENTICATED');const s=await m.Session.findOne({tokenHash:hash(token),expiresAt:{$gt:new Date()}}).lean();if(!s)fail('Oturum süresi dolmuş. Yeniden giriş yapın.',401,'UNAUTHENTICATED');req.auth=s;req.ownerId=s.ownerId;
  if(!['GET','HEAD'].includes(req.method)){const csrf=req.headers['x-csrf-token'];if(typeof csrf!=='string'||Buffer.byteLength(csrf)!==Buffer.byteLength(s.csrfToken)||!timingSafeEqual(Buffer.from(csrf),Buffer.from(s.csrfToken)))fail('İstek doğrulanamadı. Sayfayı yenileyin.',403,'CSRF')}
  next();
 });
 app.get('/api/auth/me',async(req,res)=>{const user=await m.User.findOne({id:req.ownerId}).lean();if(!user)fail('Giriş yapın.',401);res.json({user:{id:user.id,name:user.name,email:user.email},csrfToken:req.auth.csrfToken})});
 app.post('/api/auth/logout',async(req,res)=>{await m.Session.deleteOne({id:req.auth.id});res.clearCookie('raf_session',{path:'/'});res.sendStatus(204)});
 app.get('/api/library',async(req,res)=>res.json(await getInventory(req.ownerId)));
 app.post('/api/library/commands',async(req,res)=>{
  const {baseRevision,command:input}=req.body;
  const state=await getInventory(req.ownerId);
  if(Number.isInteger(baseRevision)&&baseRevision>=0&&state.revision!==baseRevision)fail('Kitaplığın başka bir işlemle değişti. Sayfayı yenileyip yeniden incele.',409,'STALE_REVISION');
  const {id,...command}=input||{};
  if(['renameBookcase','removeBookcase','editBook','removeBook'].includes(command.type))command.id=id;
  if(command.shelves)command.shelves=command.shelves.map(s=>({name:s.name}));
  res.json(await commitInventory(req.ownerId,baseRevision,applyCommand(state,command)));
 });
 app.get('/api/search',async(req,res)=>{const s=await getInventory(req.ownerId),q=normalizeText(req.query.q);res.json(q?s.books.filter(b=>normalizeText(b.title+' '+b.author+' '+b.ocrText).includes(q)).map(b=>({...b,bookcaseName:s.bookcases.find(c=>c.id===b.location.bookcaseId)?.name,shelfName:s.shelves.find(r=>r.id===b.location.shelfId)?.name})):[])});
 app.get('/api/media/:id',async(req,res)=>{const media=await m.Media.findOne({id:req.params.id,ownerId:req.ownerId}).lean();if(!media)fail('Görsel bulunamadı.',404);res.set('Cache-Control','private, max-age=300');res.type(media.mime||'image/jpeg').sendFile(await safeFile(mediaRoot,media.key),{dotfiles:'allow'})});
 app.post('/api/scans',async(req,res)=>res.status(201).json(await createScan(req.ownerId,req.body.baseRevision)));
 app.get('/api/scans',async(req,res)=>res.json(await m.ScanSession.find({ownerId:req.ownerId}).sort({createdAt:-1}).limit(100).lean()));
 app.get('/api/scans/:id',async(req,res)=>res.json(await scanDetail(req.ownerId,req.params.id)));
 const upload=multer({storage:multer.memoryStorage(),limits:{fileSize:20*1024*1024,files:1}}).single('image');
 app.post('/api/scans/:id/photos',async(req,res,next)=>{const scan=await ownScan(req.ownerId,req.params.id);if(scan.status!=='draft')fail('Tarama değiştirilemez.',409);next()},upload,async(req,res)=>{const s=await getInventory(req.ownerId);if(!s.shelves.some(r=>r.id===req.body.shelfId))fail('Raf bulunamadı.',404);if(!req.file)fail('Raf fotoğrafı gerekli.');if(await m.ScanJob.findOne({scanId:req.params.id,ownerId:req.ownerId,shelfId:req.body.shelfId}))fail('Bu rafın fotoğrafını önce kaldırın.',409);const media=await storeImage(mediaRoot,req.ownerId,req.file.buffer);res.status(201).json(await acceptPhoto(req.ownerId,req.params.id,req.body.shelfId,media.key))});
 app.delete('/api/scans/:id/photos/:jobId',async(req,res)=>{await removePhoto(req.ownerId,req.params.id,req.params.jobId);res.sendStatus(204)});
 app.post('/api/scans/:id/compare',async(req,res)=>res.json(await compareScan(req.ownerId,req.params.id)));
 app.post('/api/scans/:id/apply',async(req,res)=>res.json(await applyReview(req.ownerId,req.params.id,req.body)));
 app.post('/api/scans/:id/refresh',async(req,res)=>res.json(await refreshScan(req.ownerId,req.params.id)));
 app.post('/api/scans/:id/cancel',async(req,res)=>{await cancelScan(req.ownerId,req.params.id);res.sendStatus(204)});
 app.get('/api/jobs/:id',async(req,res)=>{const j=await m.ScanJob.findOne({id:req.params.id,ownerId:req.ownerId}).lean();if(!j)fail('İş bulunamadı.',404);res.json(j)});
 app.post('/api/jobs/:id/retry',async(req,res)=>{const j=await m.ScanJob.findOne({id:req.params.id,ownerId:req.ownerId});if(!j)fail('İş bulunamadı.',404);const scan=await ownScan(req.ownerId,j.scanId);if(scan.status!=='draft'||j.status!=='failed')fail('İş tekrar denenemez.',409);j.status='queued';j.attempts=0;j.error='';await j.save();res.json(j)});
 const importUpload=multer({storage:multer.memoryStorage(),limits:{fileSize:5*1024*1024,files:101,fields:4}}).fields([{name:'referenceJson',maxCount:1},{name:'crops',maxCount:100}]);
 app.post('/api/imports/reference',(req,res,next)=>req.is('multipart/form-data')?importUpload(req,res,next):next(),async(req,res)=>{
  let body=req.body;const crops={};
  if(req.files){try{body={baseRevision:Number(req.body.baseRevision),shelfId:req.body.shelfId,reference:JSON.parse(req.files.referenceJson?.[0].buffer.toString('utf8'))}}catch{fail('Referans JSON okunamadı.')}
   if(!Array.isArray(body.reference?.slots))fail('Referans kitap listesi gerekli.');
   const allowed=new Set(body.reference.slots.flatMap(s=>[String(s.slot_crop_file||'').split(/[\\/]/).at(-1),s.slot_name+'.jpg']));
   for(const f of req.files.crops||[]){const filename=f.originalname.split(/[\\/]/).at(-1);if(!allowed.has(filename)||crops[filename])fail('Crop dosyası referansla eşleşmiyor veya yinelenmiş.');crops[filename]=await storeImage(mediaRoot,req.ownerId,f.buffer)}
  }
  res.status(201).json(await importReference(req.ownerId,body,crops));
 });
 app.get('/api/books/:id/history',async(req,res)=>res.json(await getBookHistory(req.ownerId,req.params.id)));
 if(process.env.STATIC_ROOT){app.use(express.static(path.resolve(process.env.STATIC_ROOT)));app.get('/{*path}',(req,res,next)=>{if(req.path.startsWith('/api'))return next();res.sendFile(path.resolve(process.env.STATIC_ROOT,'index.html'))})}
 app.use((req,res)=>res.status(404).json({error:{code:'NOT_FOUND',message:'Kayıt bulunamadı.'}}));
 app.use((err,req,res,next)=>{const status=err.code===11000?409:err.code==='LIMIT_FILE_SIZE'?413:err.status||500;res.status(status).json({error:{code:err.code===11000?'DUPLICATE':err.code||'SERVER_ERROR',message:err.code===11000?'Bu kayıt zaten var.':status===413?'Fotoğraf en fazla 20 MB olabilir.':status>=500?'İşlem tamamlanamadı. Sunucu bağlantısını kontrol edin.':err.message}});if(status>=500)console.error(err.message)});
 return app;
}
