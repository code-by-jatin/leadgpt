import mongoose from 'mongoose';

const schema = new mongoose.Schema({
  campaignId: { type: mongoose.Schema.Types.ObjectId, ref: 'Campaign', required: true },
  prospectId: { type: mongoose.Schema.Types.ObjectId, ref: 'Prospect', required: true },
  mailboxId: { type: mongoose.Schema.Types.ObjectId, ref: 'Mailbox', required: true },
  sendJobId: { type: mongoose.Schema.Types.ObjectId, ref: 'SendJob' },
  webhookEventId: { type: mongoose.Schema.Types.ObjectId, ref: 'WebhookEvent' },
  direction: { type: String, enum: ['outbound', 'inbound'], required: true },
  stepNumber: Number, subject: String, sender: String, bodyHtml: String, bodyText: String, snippet: String,
  providerMessageId: String, threadId: String, inReplyTo: String, providerAccountId: String,
  status: { type: String, enum: ['queued', 'sending', 'sent', 'failed', 'cancelled', 'replied', 'bounced'], required: true },
  classification: { type: String, enum: ['INTERESTED', 'NOT_INTERESTED', 'OOO_AUTOMATED', 'OTHER'] },
  classificationConfidence: Number, classificationMethod: { type: String, enum: ['ai', 'rules'] },
  classificationError: String, sentAt: Date, receivedAt: Date, repliedAt: Date
}, { timestamps: true });

schema.index({ providerMessageId: 1 }, { unique: true, sparse: true });
schema.index({ webhookEventId: 1 }, { unique: true, sparse: true });
schema.index({ sendJobId: 1 }, { unique: true, sparse: true });
schema.index({ prospectId: 1, createdAt: 1, _id: 1 });
schema.index({ campaignId: 1, direction: 1, createdAt: -1 });
schema.index({ direction: 1, status: 1, createdAt: -1 });
schema.index({ direction: 1, receivedAt: -1, _id: -1 });
schema.index({ direction: 1, classification: 1 });
schema.index({ threadId: 1, direction: 1, providerAccountId: 1 });
export default mongoose.model('EmailConversation', schema);
