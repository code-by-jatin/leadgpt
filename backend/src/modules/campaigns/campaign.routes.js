import { Router } from 'express';
import { requireAuth } from '../auth/auth.middleware.js';
import { asyncHandler, AppError } from '../../common/errors.js';
import { paginated, success } from '../../common/responses.js';
import { parseInput } from '../../common/validate.js';
import { createCampaignSchema } from './campaign.schema.js';
import { activateCampaign, createCampaign, listCampaigns, updateCampaignStatus } from './campaign.service.js';
import { publishDueJobs } from '../sending/send-job.service.js';
import Campaign from './campaign.model.js';
import { objectIdSchema, pageQuerySchema } from '../../common/schemas.js';

const router = Router();
router.use(requireAuth);

router.get('/', asyncHandler(async (request, response) => {
  const { page, limit } = parseInput(pageQuerySchema, request.query);
  const result = await listCampaigns(page, limit);
  return paginated(response, result.data, page, limit, result.total, 'Campaigns');
}));
router.post('/', asyncHandler(async (request, response) => {
  const campaign = await createCampaign(parseInput(createCampaignSchema, request.body));
  return success(response, campaign, 'Campaign created', 201);
}));
router.get('/:campaignId', asyncHandler(async (request, response) => {
  const campaignId = parseInput(objectIdSchema, request.params.campaignId);
  const campaign = await Campaign.findById(campaignId).lean();
  if (!campaign) throw new AppError('Campaign not found', 404, 'CAMPAIGN_NOT_FOUND');
  return success(response, campaign, 'Campaign');
}));
router.post('/:campaignId/activate', asyncHandler(async (request, response) => {
  const campaign = await activateCampaign(parseInput(objectIdSchema, request.params.campaignId));
  await publishDueJobs();
  return success(response, campaign, 'Campaign activated');
}));
router.post('/:campaignId/pause', asyncHandler(async (request, response) => {
  const campaignId = parseInput(objectIdSchema, request.params.campaignId);
  return success(response, await updateCampaignStatus(campaignId, 'paused'), 'Campaign paused');
}));
router.post('/:campaignId/resume', asyncHandler(async (request, response) => {
  const campaignId = parseInput(objectIdSchema, request.params.campaignId);
  return success(response, await updateCampaignStatus(campaignId, 'active'), 'Campaign resumed');
}));
export default router;
