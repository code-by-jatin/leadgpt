import { Router } from 'express';
import { createHash, timingSafeEqual } from 'node:crypto';
import jwt from 'jsonwebtoken';
import { config } from '../../config/env.config.js';
import { AppError, asyncHandler } from '../../common/errors.js';
import { success } from '../../common/responses.js';
import { parseInput } from '../../common/validate.js';
import { loginSchema } from './auth.schema.js';
import { requireAuth } from './auth.middleware.js';

const router = Router();
const failedLogins = new Map();
const loginWindowMs = 15 * 60 * 1000;
const loginLimit = 10;

function matchesSecret(input, expected) {
  const actualHash = createHash('sha256').update(input).digest();
  const expectedHash = createHash('sha256').update(expected).digest();
  return timingSafeEqual(actualHash, expectedHash);
}

function checkLoginLimit(request) {
  const attempts = failedLogins.get(request.ip);
  if (attempts && Date.now() - attempts.startedAt < loginWindowMs && attempts.count >= loginLimit) {
    throw new AppError('Too many sign-in attempts. Wait 15 minutes and try again.', 429, 'LOGIN_RATE_LIMITED');
  }
}

function recordFailedLogin(request) {
  const current = failedLogins.get(request.ip);
  const fresh = !current || Date.now() - current.startedAt >= loginWindowMs;
  failedLogins.set(request.ip, { startedAt: fresh ? Date.now() : current.startedAt, count: fresh ? 1 : current.count + 1 });
}

router.post('/login', asyncHandler(async (request, response) => {
  checkLoginLimit(request);
  const input = parseInput(loginSchema, request.body);
  const adminEmail = config.ADMIN_EMAIL.toLowerCase();
  if (!matchesSecret(input.email, adminEmail) || !matchesSecret(input.password, config.ADMIN_PASSWORD)) {
    recordFailedLogin(request);
    throw new AppError('Email or password is incorrect', 401, 'INVALID_CREDENTIALS');
  }
  failedLogins.delete(request.ip);
  const token = jwt.sign({ email: adminEmail }, config.JWT_SECRET, { expiresIn: '12h' });
  return success(response, { token, user: { email: adminEmail } }, 'Signed in');
}));

router.get('/me', requireAuth, (request, response) => success(response, request.user, 'Current user'));
export default router;
