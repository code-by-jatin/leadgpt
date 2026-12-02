import jwt from 'jsonwebtoken';
import { config } from '../../config/env.config.js';
import { AppError } from '../../common/errors.js';

export function requireAuth(request, response, next) {
  const token = request.headers.authorization?.replace(/^Bearer\s+/i, '');
  if (!token) return next(new AppError('Authentication required', 401, 'UNAUTHENTICATED'));
  try {
    request.user = jwt.verify(token, config.JWT_SECRET);
    return next();
  } catch {
    return next(new AppError('Invalid or expired token', 401, 'UNAUTHENTICATED'));
  }
}
