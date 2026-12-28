import mongoose from 'mongoose';
const {Schema}=mongoose;
function model(name,fields,indexes=[]){const s=new Schema({id:{type:String,required:true,unique:true},ownerId:{type:String,index:true},...fields},{timestamps:true});for(const [keys,opts]of indexes)s.index(keys,opts);return mongoose.models[name]||mongoose.model(name,s)}
export const models={
 User:model('User',{name:String,email:{type:String,unique:true,required:true},passwordHash:String}),
 Session:model('Session',{tokenHash:{type:String,unique:true},csrfToken:String,expiresAt:Date},[[{expiresAt:1},{expireAfterSeconds:0}]]),
 Library:model('Library',{ownerId:{type:String,unique:true},revision:{type:Number,default:0},snapshotId:String,appliedScans:{type:[String],default:[]},committedSnapshots:{type:[String],default:[]}}),
 Snapshot:model('Snapshot',{data:Schema.Types.Mixed,scanId:String}),
 ScanSession:model('ScanSession',{baseRevision:Number,status:{type:String,default:'draft'},review:Schema.Types.Mixed,importHash:String,jobIds:{type:[String],default:[]},compareToken:String,compareUntil:Date,applyToken:String,applyUntil:Date,applyPayload:Schema.Types.Mixed}),
 ScanJob:model('ScanJob',{scanId:{type:String,index:true},shelfId:String,imageKey:String,status:{type:String,default:'queued'},attempts:{type:Number,default:0},leaseUntil:Date,leaseToken:String,observations:{type:[Schema.Types.Mixed],default:[]},error:String},[[{scanId:1,shelfId:1},{unique:true}]]),
 Media:model('Media',{key:{type:String,required:true},mime:String},[[{ownerId:1,key:1},{unique:true}]])
};
