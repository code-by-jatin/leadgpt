import { Router } from 'express';
import crypto from 'node:crypto';
import zlib from 'node:zlib';
import WebhookEvent from './webhook-event.model.js';
import { config } from '../../config/env.config.js';
import { AppError, asyncHandler } from '../../common/errors.js';
import { publishMessage } from '../../infrastructure/queue/rabbitmq.js';
import { webhookChallengeSchema, webhookSchema } from '../../common/schemas.js';
import { parseInput } from '../../common/validate.js';

const router = Router();

export function captureRawBody(request, response, next) {
  const chunks = [];
  let size = 0;
  let tooLarge = false;
  request.on('data', (chunk) => {
    size += chunk.length;
    if (size > 2_000_000) tooLarge = true;
    else if (!tooLarge) chunks.push(chunk);
  });
  request.on('end', () => {
    if (tooLarge) return next(new AppError('Webhook payload is too large', 413, 'WEBHOOK_TOO_LARGE'));
    request.rawBody = Buffer.concat(chunks);
    return next();
  });
  request.on('error', next);
}

router.get('/nylas', (request, response) => {
  const challenge = webhookChallengeSchema.safeParse(request.query);
  if (!challenge.success) return response.sendStatus(400);
  return response.status(200).send(challenge.data.challenge);
});

router.post('/nylas', asyncHandler(async (request, response) => {
  const rawBody = request.rawBody;
  const signature = request.headers['x-nylas-signature'];
  if (!verifySignature(rawBody, signature)) throw new AppError('Invalid webhook signature', 401, 'INVALID_WEBHOOK_SIGNATURE');
  let payload;
  try { payload = parseInput(webhookSchema, parseWebhookJson(rawBody, request.headers['content-encoding'])); }
  catch { throw new AppError('Invalid webhook payload', 400, 'INVALID_WEBHOOK'); }
  const event = await WebhookEvent.findOneAndUpdate({ providerEventId: payload.id }, {
    $setOnInsert: { providerEventId: payload.id, type: payload.type, payload, processingStatus: 'received' }
  }, { upsert: true, new: true });
  await publishMessage('event', { webhookEventId: String(event._id) });
  return response.sendStatus(202);
}));

function verifySignature(rawBody, signature) {
  if (!Buffer.isBuffer(rawBody) || !signature || !config.NYLAS_WEBHOOK_SECRET) return false;
  const expected = crypto.createHmac('sha256', config.NYLAS_WEBHOOK_SECRET).update(rawBody).digest();
  const received = Buffer.from(signature, 'hex');
  return received.length === expected.length && crypto.timingSafeEqual(expected, received);
}

function parseWebhookJson(rawBody, encoding) {
  const body = encoding === 'gzip' ? zlib.gunzipSync(rawBody, { maxOutputLength: 2_000_000 }) : rawBody;
  return JSON.parse(body.toString('utf8'));
}

export default router;
