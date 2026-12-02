import cron from 'node-cron';
import { connectMongo } from '../infrastructure/persistence/mongo/connect.js';
import { getChannel } from '../infrastructure/queue/rabbitmq.js';
import SendJob from '../modules/sending/send-job.model.js';
import WebhookEvent from '../modules/webhooks/webhook-event.model.js';
import Mailbox from '../modules/mailboxes/mailbox.model.js';
import Prospect from '../modules/prospects/prospect.model.js';
import EmailConversation from '../modules/conversations/email-conversation.model.js';
import { JOB_STATUS } from '../common/constants.js';
import { publishDueJobs } from '../modules/sending/send-job.service.js';
import { publishMessage } from '../infrastructure/queue/rabbitmq.js';
import { config } from '../config/env.config.js';

await connectMongo();
await getChannel();

cron.schedule(config.CRON_DUE_JOBS, runDueJobCron);

cron.schedule(config.CRON_MAINTENANCE, runMaintenanceCron);

async function runDueJobCron() {
  try {
    const published = await publishDueJobs();
    console.info('Due-job cron completed', { at: new Date().toISOString(), published });
  } catch (error) {
    console.error('Due-job cron failed', { at: new Date().toISOString(), message: error.message });
  }
}

async function runMaintenanceCron() {
  try {
    const result = await reconcileState();
    console.info('Maintenance cron completed', { at: new Date().toISOString(), ...result });
  } catch (error) {
    console.error('Maintenance cron failed', { at: new Date().toISOString(), message: error.message });
  }
}

async function reconcileState() {
  const now = new Date();
  const staleBefore = new Date(now.getTime() - 5 * 60 * 1000);
  const today = now.toISOString().slice(0, 10);
  const staleFilter = { status: JOB_STATUS.PROCESSING, claimedAt: { $lt: staleBefore } };
  const exhausted = await SendJob.find({ ...staleFilter, $expr: { $gte: ['$attempts', '$maxAttempts'] } }).select('_id prospectId').lean();
  const terminalIds = exhausted.map((job) => job._id);
  const failedJobs = await SendJob.updateMany({ _id: { $in: terminalIds }, status: JOB_STATUS.PROCESSING }, {
    $set: { status: JOB_STATUS.FAILED, lastError: 'Worker claim exhausted retries' }, $unset: { claimedAt: 1, workerId: 1 }
  });
  if (terminalIds.length) await markFailedProspects(exhausted);
  const [jobs, mailboxes, events] = await Promise.all([
    SendJob.updateMany({ ...staleFilter, $expr: { $lt: ['$attempts', '$maxAttempts'] } }, {
      $set: { status: JOB_STATUS.QUEUED, dueAt: now, lastError: 'Recovered stale worker claim' },
      $unset: { claimedAt: 1, workerId: 1 }
    }),
    Mailbox.updateMany({ dayKey: { $ne: today } }, { $set: { dayKey: today, sentToday: 0 } }),
    WebhookEvent.updateMany({ processingStatus: 'processing', updatedAt: { $lt: staleBefore } }, {
      $set: { processingStatus: 'failed', lastError: 'Recovered stale event claim' }
    })
  ]);
  const retriedEvents = await republishFailedEvents();
  return { recoveredJobs: jobs.modifiedCount, failedJobs: failedJobs.modifiedCount, resetMailboxes: mailboxes.modifiedCount,
    staleEvents: events.modifiedCount, retriedEvents };
}

async function markFailedProspects(jobs) {
  const jobIds = jobs.map((job) => job._id);
  const failed = await SendJob.find({ _id: { $in: jobIds }, status: JOB_STATUS.FAILED }).select('prospectId').lean();
  const prospectIds = failed.map((job) => job.prospectId);
  await Prospect.updateMany({ _id: { $in: prospectIds }, status: { $in: ['pending', 'scheduled', 'contacted'] } }, { $set: { status: 'failed' } });
  await EmailConversation.updateMany({ sendJobId: { $in: jobIds }, status: 'sending' }, { $set: { status: 'failed' } });
}

async function republishFailedEvents() {
  const events = await WebhookEvent.find({ processingStatus: 'failed', $expr: { $lt: ['$attempts', '$maxAttempts'] } })
    .sort({ updatedAt: 1 }).limit(50).select('_id').lean();
  let published = 0;
  for (const event of events) {
    await publishMessage('event', { webhookEventId: String(event._id) });
    await WebhookEvent.updateOne({ _id: event._id, processingStatus: 'failed' }, { $set: { processingStatus: 'received' } });
    published += 1;
  }
  return published;
}
