export const PROSPECT_STATUS = Object.freeze({
  PENDING: 'pending', SCHEDULED: 'scheduled', CONTACTED: 'contacted', REPLIED: 'replied',
  BOUNCED: 'bounced', FAILED: 'failed', STOPPED: 'stopped', CANCELLED: 'cancelled'
});

export const JOB_STATUS = Object.freeze({
  QUEUED: 'queued', PUBLISHED: 'published', PROCESSING: 'processing',
  SENT: 'sent', FAILED: 'failed', CANCELLED: 'cancelled'
});

export const CONVERSATION_STATUS = Object.freeze({
  QUEUED: 'queued', SENDING: 'sending', SENT: 'sent', FAILED: 'failed',
  CANCELLED: 'cancelled', REPLIED: 'replied', BOUNCED: 'bounced'
});
