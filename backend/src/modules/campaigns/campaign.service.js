import Campaign from './campaign.model.js';
import Mailbox from '../mailboxes/mailbox.model.js';
import Prospect from '../prospects/prospect.model.js';
import SendJob from '../sending/send-job.model.js';
import { AppError } from '../../common/errors.js';
import { JOB_STATUS, PROSPECT_STATUS } from '../../common/constants.js';
import { config } from '../../config/env.config.js';

export async function createCampaign(input) {
  const mailbox = await Mailbox.findById(input.mailboxId).lean();
  if (!mailbox || mailbox.status !== 'connected') throw new AppError('Choose a connected mailbox', 400, 'MAILBOX_NOT_CONNECTED');
  return Campaign.create(input);
}

export async function activateCampaign(campaignId) {
  const campaign = await Campaign.findById(campaignId);
  if (!campaign) throw new AppError('Campaign not found', 404, 'CAMPAIGN_NOT_FOUND');
  if (campaign.status === 'paused') throw new AppError('Resume the campaign before activating', 409, 'CAMPAIGN_PAUSED');
  campaign.status = 'active';
  campaign.activatedAt = campaign.activatedAt || new Date();
  await campaign.save();
  await ensureInitialJobs(campaign);
  return campaign;
}

export async function ensureInitialJobs(campaign) {
  const firstStep = campaign.steps[0];
  const now = new Date();
  const cursor = Prospect.find({ campaignId: campaign._id, status: PROSPECT_STATUS.PENDING })
    .select('_id').lean().cursor();
  let operations = [];
  for await (const { _id } of cursor) {
    operations.push({ updateOne: {
      filter: { prospectId: _id, stepNumber: firstStep.stepNumber },
      update: { $setOnInsert: { campaignId: campaign._id, prospectId: _id, stepNumber: firstStep.stepNumber,
        dueAt: now, status: JOB_STATUS.QUEUED, idempotencyKey: `${campaign._id}:${_id}:${firstStep.stepNumber}`,
        attempts: 0, maxAttempts: config.MAX_SEND_ATTEMPTS } },
      upsert: true
    } });
    if (operations.length === 500) {
      await SendJob.bulkWrite(operations, { ordered: false });
      operations = [];
    }
  }
  if (operations.length) await SendJob.bulkWrite(operations, { ordered: false });
}

export async function listCampaigns(page, limit) {
  const [data, total] = await Promise.all([
    Campaign.find().select('name status activatedAt mailboxId steps.stepNumber createdAt updatedAt')
      .populate('mailboxId', 'email status').sort({ createdAt: -1, _id: -1 })
      .skip((page - 1) * limit).limit(limit).lean(),
    Campaign.countDocuments()
  ]);
  return { data, total };
}

export async function updateCampaignStatus(campaignId, status) {
  const updated = await Campaign.findByIdAndUpdate(campaignId, { status }, { new: true, runValidators: true });
  if (!updated) throw new AppError('Campaign not found', 404, 'CAMPAIGN_NOT_FOUND');
  return updated;
}
