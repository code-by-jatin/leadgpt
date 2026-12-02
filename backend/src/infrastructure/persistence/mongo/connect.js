import mongoose from 'mongoose';
import { config } from '../../../config/env.config.js';

export async function connectMongo() {
  mongoose.set('strictQuery', true);
  await mongoose.connect(config.MONGODB_URI, { serverSelectionTimeoutMS: 10000 });
  console.info('MongoDB connected');
}
