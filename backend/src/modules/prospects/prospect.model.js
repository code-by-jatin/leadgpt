import mongoose from 'mongoose';
import { PROSPECT_STATUS } from '../../common/constants.js';

const schema = new mongoose.Schema({
  campaignId: { type: mongoose.Schema.Types.ObjectId, ref: 'Campaign', required: true },
  mailboxId: { type: mongoose.Schema.Types.ObjectId, ref: 'Mailbox', required: true },
  firstName: { type: String, default: '' }, lastName: { type: String, default: '' },
  email: { type: String, required: true, lowercase: true, trim: true },
  company: { type: String, default: '' }, title: { type: String, default: '' },
  status: { type: String, enum: Object.values(PROSPECT_STATUS), default: PROSPECT_STATUS.PENDING },
  currentStep: { type: Number, default: 0 }, lastOutboundAt: Date, lastInboundAt: Date,
  repliedAt: Date, stoppedReason: String, lastEmailConversationId: mongoose.Schema.Types.ObjectId,
  lastProviderThreadId: String
}, { timestamps: true });

schema.index({ campaignId: 1, email: 1 }, { unique: true });
schema.index({ campaignId: 1, status: 1, createdAt: -1 });
schema.index({ campaignId: 1, createdAt: -1, _id: -1 });
schema.index({ createdAt: -1, _id: -1 });
schema.index({ mailboxId: 1, email: 1, lastOutboundAt: -1 });
export default mongoose.model('Prospect', schema);
