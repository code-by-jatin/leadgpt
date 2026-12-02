import mongoose from 'mongoose';

const schema = new mongoose.Schema({
  email: { type: String, required: true, lowercase: true, trim: true, unique: true },
  provider: { type: String, default: 'nylas' },
  nylasGrantId: { type: String, required: true, unique: true },
  nylasAccountId: String,
  status: { type: String, enum: ['connected', 'disconnected', 'error'], default: 'connected' },
  dailyLimit: { type: Number, default: 20 }, sentToday: { type: Number, default: 0 },
  dayKey: { type: String, default: '' }, lastError: String
}, { timestamps: true });

export default mongoose.model('Mailbox', schema);
