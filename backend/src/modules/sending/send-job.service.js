import SendJob from './send-job.model.js';
import { JOB_STATUS } from '../../common/constants.js';
import { publishMessage } from '../../infrastructure/queue/rabbitmq.js';

export async function publishDueJobs(now = new Date(), limit = 100) {
  const jobs = await SendJob.find({ status: JOB_STATUS.QUEUED, dueAt: { $lte: now } })
    .sort({ dueAt: 1 }).limit(limit).select('_id').lean();
  let published = 0;
  for (const job of jobs) {
    try {
      await publishMessage('send', { sendJobId: String(job._id) });
      await SendJob.updateOne({ _id: job._id, status: JOB_STATUS.QUEUED }, {
        $set: { status: JOB_STATUS.PUBLISHED, publishedToQueueAt: new Date() }
      });
      published += 1;
    } catch (error) {
      console.error('Send job publish failed', { sendJobId: String(job._id), message: error.message });
    }
  }
  return published;
}

export async function cancelProspectJobs(prospectId) {
  return SendJob.updateMany({ prospectId, status: { $in: [JOB_STATUS.QUEUED, JOB_STATUS.PUBLISHED] } }, {
    $set: { status: JOB_STATUS.CANCELLED, lastError: 'Prospect replied' }
  });
}
