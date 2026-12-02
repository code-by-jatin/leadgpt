import { config } from '../../config/env.config.js';
import { AppError } from '../../common/errors.js';
import { z } from 'zod';

const sentMessageSchema = z.object({ id: z.string().min(1), thread_id: z.string().optional() }).passthrough();

export function getNylasAuthorizationUrl(state) {
  const url = new URL('/v3/connect/auth', config.NYLAS_API_URI);
  url.searchParams.set('client_id', config.NYLAS_CLIENT_ID);
  url.searchParams.set('redirect_uri', config.NYLAS_REDIRECT_URI);
  url.searchParams.set('response_type', 'code');
  url.searchParams.set('state', state);
  url.searchParams.set('provider', 'google');
  url.searchParams.set('scope', 'https://www.googleapis.com/auth/gmail.send https://www.googleapis.com/auth/gmail.readonly');
  return url.toString();
}

export async function exchangeNylasCode(code) {
  const response = await fetch(`${config.NYLAS_API_URI}/v3/connect/token`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ client_id: config.NYLAS_CLIENT_ID, client_secret: config.NYLAS_API_KEY,
      code, redirect_uri: config.NYLAS_REDIRECT_URI, grant_type: 'authorization_code' })
  });
  const result = await response.json();
  if (!response.ok || !result.grant_id) throw new AppError('Nylas authorization failed', 502, 'NYLAS_OAUTH_FAILED');
  const grant = await nylasRequest(`/v3/grants/${result.grant_id}`);
  const data = grant.data || grant;
  return { grantId: result.grant_id, accountId: data.account_id || data.id || result.grant_id,
    email: result.email || data.email };
}

export async function sendNylasMessage(mailbox, prospect, content, idempotencyKey) {
  const response = await fetch(`${config.NYLAS_API_URI}/v3/grants/${mailbox.nylasGrantId}/messages/send`, {
    method: 'POST', headers: nylasHeaders({ 'Idempotency-Key': idempotencyKey }),
    body: JSON.stringify({ to: [{ email: prospect.email, name: `${prospect.firstName} ${prospect.lastName}`.trim() }],
      subject: content.subject, body: content.body }), signal: AbortSignal.timeout(30000)
  });
  const data = await response.json();
  if (!response.ok) throw new AppError(data.error?.message || 'Nylas send failed', 502, 'NYLAS_SEND_FAILED');
  return sentMessageSchema.parse(data.data || data);
}

export async function fetchNylasMessage(grantId, messageId) {
  return nylasRequest(`/v3/grants/${grantId}/messages/${encodeURIComponent(messageId)}`);
}

export async function deleteNylasGrant(grantId) {
  const response = await fetch(`${config.NYLAS_API_URI}/v3/grants/${encodeURIComponent(grantId)}`, {
    method: 'DELETE', headers: nylasHeaders()
  });
  if (!response.ok && response.status !== 404) {
    throw new AppError('Nylas could not disconnect the mailbox', 502, 'NYLAS_DISCONNECT_FAILED');
  }
}

async function nylasRequest(path) {
  const response = await fetch(`${config.NYLAS_API_URI}${path}`, { headers: nylasHeaders() });
  const data = await response.json();
  if (!response.ok) throw new AppError('Nylas API request failed', 502, 'NYLAS_REQUEST_FAILED');
  return data;
}

function nylasHeaders(extra = {}) {
  return { Authorization: `Bearer ${config.NYLAS_API_KEY}`, 'Content-Type': 'application/json', ...extra };
}
