import Prospect from './prospect.model.js';
import Campaign from '../campaigns/campaign.model.js';
import { AppError } from '../../common/errors.js';
import { ensureInitialJobs } from '../campaigns/campaign.service.js';
import { publishDueJobs } from '../sending/send-job.service.js';

export async function importProspects(campaignId, rows) {
  const campaign = await Campaign.findById(campaignId).select('_id mailboxId status steps').lean();
  if (!campaign) throw new AppError('Campaign not found', 404, 'CAMPAIGN_NOT_FOUND');
  const uniqueRows = [...new Map(rows.map((row) => [row.email, row])).values()];
  if (!uniqueRows.length) {
    await queueActiveCampaign(campaign);
    return { imported: 0, duplicates: 0 };
  }
  const operations = uniqueRows.map((row) => ({ updateOne: {
    filter: { campaignId, email: row.email },
    update: { $setOnInsert: { ...row, campaignId, mailboxId: campaign.mailboxId, status: 'pending', currentStep: 0 } },
    upsert: true
  } }));
  const result = await Prospect.bulkWrite(operations, { ordered: false });
  await queueActiveCampaign(campaign);
  const imported = result.upsertedCount || 0;
  return { imported, duplicates: rows.length - imported };
}

async function queueActiveCampaign(campaign) {
  if (campaign.status !== 'active') return;
  await ensureInitialJobs(campaign);
  await publishDueJobs();
}

export async function listProspects(campaignId, page, limit) {
  const filter = campaignId ? { campaignId } : {};
  const [data, total] = await Promise.all([
    Prospect.find(filter).select('firstName lastName email company title status currentStep createdAt')
      .sort({ createdAt: -1, _id: -1 }).skip((page - 1) * limit).limit(limit).lean(),
    Prospect.countDocuments(filter)
  ]);
  return { data, total };
}

export async function getProspect(prospectId) {
  const prospect = await Prospect.findById(prospectId).lean();
  if (!prospect) throw new AppError('Prospect not found', 404, 'PROSPECT_NOT_FOUND');
  return prospect;
}
