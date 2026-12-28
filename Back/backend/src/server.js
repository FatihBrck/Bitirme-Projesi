import 'dotenv/config';
import mongoose from 'mongoose';
import {createApp} from './app.js';
import {models} from './Models/index.js';
await mongoose.connect(process.env.MONGO_URI||'mongodb://127.0.0.1:27017/raf');
await Promise.all(Object.values(models).map(model=>model.init()));
const app=createApp();app.listen(Number(process.env.PORT||3100),process.env.BIND_HOST||'0.0.0.0',()=>console.log('Raf API hazır.'));
