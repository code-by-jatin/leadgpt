import { Router } from 'express';
import multer from 'multer';
import { parse } from 'csv-parse/sync';
import { requireAuth } from '../auth/auth.middleware.js';
import { AppError, asyncHandler } from '../../common/errors.js';
import { paginated, success } from '../../common/responses.js';
import { csvProspectSchema } from './prospect.schema.js';
import { getProspect, importProspects, listProspects } from './prospect.service.js';
import { parseInput } from '../../common/validate.js';
import { conversationTimeline } from '../conversations/conversation.service.js';
import { objectIdSchema, pageQuerySchema } from '../../common/schemas.js';

const router = Router();
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 2_000_000 } });
router.use(requireAuth);

router.post('/campaigns/:campaignId/prospects/import', upload.single('file'), asyncHandler(async (request, response) => {
  const campaignId = parseInput(objectIdSchema, request.params.campaignId);
  if (!request.file) throw new AppError('Upload a CSV file', 400, 'CSV_REQUIRED');
  let rows;
  try { rows = parse(request.file.buffer, { columns: true, skip_empty_lines: true, trim: true, bom: true }); }
  catch { throw new AppError('The CSV file could not be parsed', 400, 'INVALID_CSV'); }
  if (rows.length > 10000) throw new AppError('CSV files can contain at most 10,000 rows', 400, 'CSV_TOO_MANY_ROWS');
  const valid = [];
  const invalidRows = [];
  let invalid = 0;
  rows.forEach((row, index) => {
    const result = csvProspectSchema.safeParse(row);
    if (result.success) valid.push(result.data);
    else {
      invalid += 1;
      if (invalidRows.length < 20) invalidRows.push({ row: index + 2, message: 'Invalid or missing CSV fields' });
    }
  });
  const imported = await importProspects(campaignId, valid);
  return success(response, { ...imported, invalid, invalidRows }, 'CSV import complete');
}));

router.get('/campaigns/:campaignId/prospects', asyncHandler(async (request, response) => {
  const campaignId = parseInput(objectIdSchema, request.params.campaignId);
  const { page, limit } = parseInput(pageQuerySchema, request.query);
  const result = await listProspects(campaignId, page, limit);
  return paginated(response, result.data, page, limit, result.total, 'Prospects');
}));

router.get('/prospects/:prospectId', asyncHandler(async (request, response) => {
  const prospect = await getProspect(parseInput(objectIdSchema, request.params.prospectId));
  const conversations = await conversationTimeline(prospect._id);
  return success(response, { prospect, conversations }, 'Prospect detail');
}));
router.get('/prospects/:prospectId/conversations', asyncHandler(async (request, response) => {
  const prospect = await getProspect(parseInput(objectIdSchema, request.params.prospectId));
  return success(response, await conversationTimeline(prospect._id), 'Conversation timeline');
}));
export default router;
