import mongoose from 'mongoose';

const stepSchema = new mongoose.Schema({
  stepNumber: { type: Number, required: true, min: 1 },
  subject: { type: String, required: true, trim: true },
  body: { type: String, required: true },
  delayMinutes: { type: Number, required: true, min: 0 }
}, { _id: false });

const schema = new mongoose.Schema({
  name: { type: String, required: true, trim: true },
  status: { type: String, enum: ['draft', 'active', 'paused', 'completed'], default: 'draft' },
  activatedAt: Date,
  mailboxId: { type: mongoose.Schema.Types.ObjectId, ref: 'Mailbox', required: true },
  steps: { type: [stepSchema], validate: (steps) => steps.length >= 2 }
}, { timestamps: true });

schema.index({ status: 1, updatedAt: -1 });
schema.index({ mailboxId: 1, status: 1 });
schema.index({ createdAt: -1, _id: -1 });
export default mongoose.model('Campaign', schema);
