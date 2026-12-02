import { Router } from 'express';
import jwt from 'jsonwebtoken';
import Mailbox from './mailbox.model.js';
import { config } from '../../config/env.config.js';
import { AppError, asyncHandler } from '../../common/errors.js';
import { success } from '../../common/responses.js';
import { requireAuth } from '../auth/auth.middleware.js';
import { getNylasAuthorizationUrl, exchangeNylasCode, deleteNylasGrant } from '../../infrastructure/integrations/nylas.js';
import { objectIdSchema } from '../../common/schemas.js';
import { parseInput } from '../../common/validate.js';
import { nylasCallbackSchema } from '../../common/schemas.js';

const router = Router();

router.get('/', requireAuth, asyncHandler(async (request, response) => {
  const mailboxes = await Mailbox.find().select('-nylasGrantId -nylasAccountId').sort({ createdAt: -1 }).lean();
  return success(response, mailboxes, 'Mailboxes');
}));

router.get('/nylas/connect', requireAuth, asyncHandler(async (request, response) => {
  if (!config.NYLAS_CLIENT_ID || !config.NYLAS_API_KEY) {
    throw new AppError('Configure Nylas credentials first', 503, 'NYLAS_NOT_CONFIGURED');
  }
  const state = jwt.sign({ purpose: 'nylas-oauth' }, config.JWT_SECRET, { expiresIn: '10m' });
  return success(response, { url: getNylasAuthorizationUrl(state) }, 'OAuth URL created');
}));

router.get('/nylas/callback', asyncHandler(async (request, response) => {
  const { code, state: stateToken } = parseInput(nylasCallbackSchema, request.query);
  let state;
  try { state = jwt.verify(stateToken, config.JWT_SECRET); }
  catch { throw new AppError('Invalid OAuth state', 400, 'INVALID_OAUTH_STATE'); }
  if (state.purpose !== 'nylas-oauth') throw new AppError('Invalid OAuth state', 400, 'INVALID_OAUTH_STATE');
  const account = await exchangeNylasCode(code);
  if (!account.email) throw new AppError('Nylas did not return the connected email', 502, 'NYLAS_EMAIL_MISSING');
  await Mailbox.findOneAndUpdate({ email: account.email.toLowerCase() }, {
    $set: { email: account.email, nylasGrantId: account.grantId, nylasAccountId: account.accountId, status: 'connected' },
    $setOnInsert: { dailyLimit: config.DAILY_SEND_LIMIT, sentToday: 0 }
  }, { upsert: true, new: true, runValidators: true });
  return response.redirect(`${config.FRONTEND_URL}/mailboxes?connected=1`);
}));

router.post('/:mailboxId/disconnect', requireAuth, asyncHandler(async (request, response) => {
  const mailboxId = parseInput(objectIdSchema, request.params.mailboxId);
  const current = await Mailbox.findById(mailboxId);
  if (!current) throw new AppError('Mailbox not found', 404, 'MAILBOX_NOT_FOUND');
  if (current.status === 'connected') await deleteNylasGrant(current.nylasGrantId);
  const mailbox = await Mailbox.findByIdAndUpdate(mailboxId, { status: 'disconnected' }, { new: true })
    .select('-nylasGrantId -nylasAccountId');
  return success(response, mailbox, 'Mailbox disconnected');
}));
export default router;
