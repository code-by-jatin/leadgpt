import mongoose from 'mongoose';

const schema = new mongoose.Schema({
  providerEventId: { type: String, required: true, unique: true },
  type: { type: String, required: true }, payload: { type: mongoose.Schema.Types.Mixed, required: true },
  processingStatus: { type: String, enum: ['received', 'processing', 'processed', 'failed'], default: 'received' },
  attempts: { type: Number, default: 0 }, maxAttempts: { type: Number, default: 3 }, processedAt: Date, lastError: String
}, { timestamps: true });

schema.index({ processingStatus: 1, createdAt: 1 });
schema.index({ processingStatus: 1, type: 1, 'payload.data.object.thread_id': 1 });
export default mongoose.model('WebhookEvent', schema);
