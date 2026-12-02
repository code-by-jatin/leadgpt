import SendJob from './send-job.model.js';
import Campaign from '../campaigns/campaign.model.js';
import Prospect from '../prospects/prospect.model.js';
import Mailbox from '../mailboxes/mailbox.model.js';
import EmailConversation from '../conversations/email-conversation.model.js';
import { config } from '../../config/env.config.js';
import { JOB_STATUS } from '../../common/constants.js';
import { sendNylasMessage } from '../../infrastructure/integrations/nylas.js';
import WebhookEvent from '../webhooks/webhook-event.model.js';

export async function processSendJob(sendJobId, workerId) {
  const job = await claimSendJob(sendJobId, workerId);
  if (!job) return;
  const state = await loadSendState(job);
  if (!state) return cancelJob(job._id, 'Related campaign, prospect, or mailbox is missing');
  if (!['pending', 'scheduled', 'contacted'].includes(state.prospect.status)) {
    return cancelJob(job._id, 'Prospect is no longer eligible');
  }
  if (state.campaign.status !== 'active') return deferJob(job._id, 'Campaign is paused or inactive');
  if (!state.mailbox || state.mailbox.status !== 'connected') return failJob(job, 'Mailbox is disconnected');
  if (await hasPendingReplyEvent(state.prospect, state.mailbox)) return deferJob(job._id, 'Reply webhook is being processed');
  if (!await reserveQuota(state.mailbox)) return deferJob(job._id, 'Daily mailbox limit reached', 60);
  return sendClaimedJob(job, state);
}

async function claimSendJob(sendJobId, workerId) {
  return SendJob.findOneAndUpdate({ _id: sendJobId, status: { $in: [JOB_STATUS.QUEUED, JOB_STATUS.PUBLISHED] }, dueAt: { $lte: new Date() } }, {
    $set: { status: JOB_STATUS.PROCESSING, claimedAt: new Date(), workerId }, $inc: { attempts: 1 }
  }, { new: true });
}

async function loadSendState(job) {
  const [campaign, prospect] = await Promise.all([
    Campaign.findById(job.campaignId).lean(), Prospect.findById(job.prospectId).lean()
  ]);
  if (!campaign || !prospect) return null;
  const mailbox = await Mailbox.findById(campaign.mailboxId);
  const step = campaign.steps.find((item) => item.stepNumber === job.stepNumber);
  return step ? { campaign, prospect, mailbox, step } : null;
}

async function reserveQuota(mailbox) {
  const today = new Date().toISOString().slice(0, 10);
  await Mailbox.updateOne({ _id: mailbox._id, dayKey: { $ne: today } }, { $set: { dayKey: today, sentToday: 0 } });
  const result = await Mailbox.updateOne({ _id: mailbox._id, dayKey: today, sentToday: { $lt: mailbox.dailyLimit } }, { $inc: { sentToday: 1 } });
  return result.modifiedCount === 1;
}

async function sendClaimedJob(job, state) {
  const content = renderStep(state.step, state.prospect);
  const eligibility = await recheckEligibility(job, state);
  if (eligibility !== 'eligible') {
    await Mailbox.updateOne({ _id: state.mailbox._id, sentToday: { $gt: 0 } }, { $inc: { sentToday: -1 } });
    if (eligibility === 'paused') return deferJob(job._id, 'Campaign paused before provider send');
    if (eligibility === 'reply-pending') return deferJob(job._id, 'Reply webhook is being processed');
    return cancelJob(job._id, 'Prospect stopped before provider send');
  }
  let draft;
  try {
    draft = await createSendingConversation(job, state, content);
    const sent = config.DRY_RUN === 'true' ? dryRunMessage(job) : await sendNylasMessage(state.mailbox, state.prospect, content, job.idempotencyKey);
    await persistSuccessfulSend(job, state, draft, sent);
  } catch (error) {
    await Mailbox.updateOne({ _id: state.mailbox._id, sentToday: { $gt: 0 } }, { $inc: { sentToday: -1 } });
    await failJob(job, error.message, draft?._id);
  }
}

async function recheckEligibility(job, state) {
  const [prospect, campaign] = await Promise.all([
    Prospect.findById(job.prospectId).select('status').lean(),
    Campaign.findById(job.campaignId).select('status').lean()
  ]);
  if (!prospect || !['pending', 'scheduled', 'contacted'].includes(prospect.status)) return 'stopped';
  if (campaign?.status !== 'active') return 'paused';
  return await hasPendingReplyEvent(state.prospect, state.mailbox) ? 'reply-pending' : 'eligible';
}

async function hasPendingReplyEvent(prospect, mailbox) {
  const relations = [
    { 'payload.data.object.grant_id': mailbox.nylasGrantId },
    { 'payload.data.object.to.email': mailbox.email }
  ];
  if (prospect.lastProviderThreadId) relations.push({ 'payload.data.object.thread_id': prospect.lastProviderThreadId });
  return WebhookEvent.exists({ processingStatus: { $in: ['received', 'processing', 'failed'] },
    type: /^message\.created/, 'payload.data.object.from.email': prospect.email, $or: relations });
}

function renderStep(step, prospect) {
  const vars = { firstName: prospect.firstName || '', company: prospect.company || '' };
  const render = (value) => value.replace(/{{\s*(firstName|company)\s*}}/g, (_, key) => vars[key]);
  return { subject: render(step.subject), body: render(step.body) };
}

function dryRunMessage(job) {
  console.info('DRY_RUN: intended email send', { sendJobId: String(job._id), prospectId: String(job.prospectId), stepNumber: job.stepNumber });
  return { id: `dry-run-${job._id}`, thread_id: `dry-run-thread-${job._id}` };
}

async function createSendingConversation(job, state, content) {
  return EmailConversation.findOneAndUpdate({ sendJobId: job._id }, { $setOnInsert: {
    campaignId: job.campaignId, prospectId: job.prospectId, mailboxId: state.mailbox._id,
    sendJobId: job._id, direction: 'outbound', stepNumber: job.stepNumber,
    subject: content.subject, bodyText: content.body, snippet: content.body.slice(0, 240), status: 'sending'
  } }, { upsert: true, new: true });
}

async function persistSuccessfulSend(job, state, conversation, message) {
  const sentAt = new Date();
  await EmailConversation.updateOne({ _id: conversation._id }, { $set: {
    status: 'sent', providerMessageId: message.id, threadId: message.thread_id,
    providerAccountId: state.mailbox.nylasGrantId, sentAt
  } });
  await Prospect.updateOne({ _id: job.prospectId, status: { $in: ['pending', 'scheduled', 'contacted'] } }, {
    $set: { status: 'contacted', currentStep: job.stepNumber, lastOutboundAt: sentAt,
      lastEmailConversationId: conversation._id, lastProviderThreadId: message.thread_id }
  });
  await scheduleNextJob(job, state.campaign, sentAt);
  await SendJob.updateOne({ _id: job._id }, { $set: {
    status: JOB_STATUS.SENT, providerMessageId: message.id, providerThreadId: message.thread_id
  }, $unset: { lastError: 1 } });
}

async function scheduleNextJob(job, campaign, sentAt) {
  const nextStep = campaign.steps.find((step) => step.stepNumber === job.stepNumber + 1);
  if (!nextStep) return;
  const eligible = await Prospect.exists({ _id: job.prospectId, status: { $in: ['pending', 'scheduled', 'contacted'] } });
  if (!eligible) return;
  const dueAt = new Date(sentAt.getTime() + nextStep.delayMinutes * 60000);
  await SendJob.updateOne({ prospectId: job.prospectId, stepNumber: nextStep.stepNumber }, { $setOnInsert: {
    campaignId: job.campaignId, prospectId: job.prospectId, stepNumber: nextStep.stepNumber, dueAt,
    status: JOB_STATUS.QUEUED, attempts: 0, maxAttempts: config.MAX_SEND_ATTEMPTS,
    idempotencyKey: `${job.campaignId}:${job.prospectId}:${nextStep.stepNumber}`
  } }, { upsert: true });
  await Prospect.updateOne({ _id: job.prospectId, status: 'contacted' }, { $set: { status: 'scheduled' } });
  const replied = await Prospect.exists({ _id: job.prospectId, status: 'replied' });
  if (replied) await SendJob.updateMany({ prospectId: job.prospectId, status: { $in: [JOB_STATUS.QUEUED, JOB_STATUS.PUBLISHED] } }, {
    $set: { status: JOB_STATUS.CANCELLED, lastError: 'Prospect replied' }
  });
}

async function deferJob(jobId, reason, minutes = 1) {
  await SendJob.updateOne({ _id: jobId }, { $set: {
    status: JOB_STATUS.QUEUED, dueAt: new Date(Date.now() + minutes * 60000), lastError: reason
  }, $inc: { attempts: -1 }, $unset: { claimedAt: 1, workerId: 1 } });
}

async function cancelJob(jobId, reason) {
  await SendJob.updateOne({ _id: jobId }, { $set: { status: JOB_STATUS.CANCELLED, lastError: reason } });
}

async function failJob(job, reason, conversationId) {
  const terminal = job.attempts >= job.maxAttempts;
  const retryMinutes = Math.min(60, 2 ** job.attempts);
  await SendJob.updateOne({ _id: job._id }, { $set: {
    status: terminal ? JOB_STATUS.FAILED : JOB_STATUS.QUEUED,
    dueAt: new Date(Date.now() + retryMinutes * 60000), lastError: reason
  }, $unset: { claimedAt: 1, workerId: 1 } });
  if (conversationId) await EmailConversation.updateOne({ _id: conversationId }, { $set: { status: 'failed' } });
  if (terminal) await Prospect.updateOne({ _id: job.prospectId, status: { $in: ['pending', 'scheduled', 'contacted'] } }, { $set: { status: 'failed' } });
}
