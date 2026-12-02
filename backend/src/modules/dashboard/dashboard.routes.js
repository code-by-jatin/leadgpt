import { Router } from 'express';
import { requireAuth } from '../auth/auth.middleware.js';
import Prospect from '../prospects/prospect.model.js';
import Campaign from '../campaigns/campaign.model.js';
import SendJob from '../sending/send-job.model.js';
import EmailConversation from '../conversations/email-conversation.model.js';
import { success, paginated } from '../../common/responses.js';
import { asyncHandler } from '../../common/errors.js';
import { jobsQuerySchema, pageQuerySchema } from '../../common/schemas.js';
import { parseInput } from '../../common/validate.js';
import { config } from '../../config/env.config.js';

const router = Router();
router.use(requireAuth);

router.get('/dashboard', asyncHandler(async (request, response) => {
  const [prospects, sent, replies, interested, failed, activeCampaigns] = await Promise.all([
    Prospect.countDocuments(), EmailConversation.countDocuments({ direction: 'outbound', status: 'sent' }),
    EmailConversation.countDocuments({ direction: 'inbound', status: 'replied' }),
    EmailConversation.countDocuments({ direction: 'inbound', classification: 'INTERESTED' }),
    Prospect.countDocuments({ status: 'failed' }), Campaign.countDocuments({ status: 'active' })
  ]);
  return success(response, { prospects, sent, replies, interested, failed, activeCampaigns, dryRun: config.DRY_RUN === 'true' }, 'Dashboard');
}));

router.get('/inbox', asyncHandler(async (request, response) => {
  const { page, limit } = parseInput(pageQuerySchema, request.query);
  const filter = { direction: 'inbound' };
  const [data, total] = await Promise.all([
    EmailConversation.find(filter).select('prospectId campaignId sender subject snippet classification receivedAt createdAt')
      .populate('prospectId', 'firstName lastName email company')
      .populate('campaignId', 'name').sort({ receivedAt: -1, _id: -1 }).skip((page - 1) * limit).limit(limit).lean(),
    EmailConversation.countDocuments(filter)
  ]);
  return paginated(response, data, page, limit, total, 'Inbox');
}));

router.get('/jobs', asyncHandler(async (request, response) => {
  const { page, limit, status } = parseInput(jobsQuerySchema, request.query);
  const filter = status ? { status } : {};
  const [data, total] = await Promise.all([
    SendJob.find(filter).select('stepNumber dueAt attempts maxAttempts lastError status createdAt')
      .sort({ createdAt: -1, _id: -1 }).skip((page - 1) * limit).limit(limit).lean(),
    SendJob.countDocuments(filter)
  ]);
  return paginated(response, data, page, limit, total, 'Jobs');
}));
export default router;
