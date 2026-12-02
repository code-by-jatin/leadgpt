import mongoose from 'mongoose';
import { JOB_STATUS } from '../../common/constants.js';

const schema = new mongoose.Schema({
  campaignId: { type: mongoose.Schema.Types.ObjectId, ref: 'Campaign', required: true },
  prospectId: { type: mongoose.Schema.Types.ObjectId, ref: 'Prospect', required: true },
  stepNumber: { type: Number, required: true }, dueAt: { type: Date, required: true },
  status: { type: String, enum: Object.values(JOB_STATUS), default: JOB_STATUS.QUEUED },
  attempts: { type: Number, default: 0 }, maxAttempts: { type: Number, default: 3 },
  lastError: String, idempotencyKey: { type: String, required: true, unique: true },
  publishedToQueueAt: Date, claimedAt: Date, workerId: String, providerMessageId: String, providerThreadId: String
}, { timestamps: true });

schema.index({ prospectId: 1, stepNumber: 1 }, { unique: true });
schema.index({ status: 1, dueAt: 1 });
schema.index({ status: 1, claimedAt: 1 });
schema.index({ status: 1, createdAt: -1, _id: -1 });
schema.index({ createdAt: -1, _id: -1 });
export default mongoose.model('SendJob', schema);
