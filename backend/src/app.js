import express from 'express';
import cors from 'cors';
import pino from 'pino';
import { config } from './config/env.config.js';
import { AppError, errorHandler } from './common/errors.js';
import authRoutes from './modules/auth/auth.routes.js';
import mailboxRoutes from './modules/mailboxes/mailbox.routes.js';
import campaignRoutes from './modules/campaigns/campaign.routes.js';
import prospectRoutes from './modules/prospects/prospect.routes.js';
import webhookRoutes, { captureRawBody } from './modules/webhooks/webhook.routes.js';
import dashboardRoutes from './modules/dashboard/dashboard.routes.js';

const logger = pino({ level: config.NODE_ENV === 'development' ? 'debug' : 'info' });
const app = express();
app.disable('x-powered-by');
app.use(cors({ origin: config.FRONTEND_URL }));
app.use((request, response, next) => {
  response.setHeader('X-Content-Type-Options', 'nosniff');
  response.setHeader('X-Frame-Options', 'DENY');
  response.setHeader('Referrer-Policy', 'no-referrer');
  response.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  next();
});
app.use((request, response, next) => { request.log = logger; next(); });
app.use('/api/webhooks', captureRawBody, webhookRoutes);
app.use(express.json({ limit: '1mb' }));
app.get('/health', (request, response) => response.json({ status: 'ok' }));
app.use('/api/auth', authRoutes);
app.use('/api/mailboxes', mailboxRoutes);
app.use('/api/campaigns', campaignRoutes);
app.use('/api', prospectRoutes);
app.use('/api', dashboardRoutes);
app.use((request, response, next) => next(new AppError('Route not found', 404, 'NOT_FOUND')));
app.use(errorHandler);

export default app;
