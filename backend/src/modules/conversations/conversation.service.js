import EmailConversation from './email-conversation.model.js';
import Prospect from '../prospects/prospect.model.js';
import WebhookEvent from '../webhooks/webhook-event.model.js';
import Mailbox from '../mailboxes/mailbox.model.js';
import { fetchNylasMessage } from '../../infrastructure/integrations/nylas.js';
import { classifyReply } from './classifier.js';
import { cancelProspectJobs } from '../sending/send-job.service.js';

export function conversationTimeline(prospectId) {
  return EmailConversation.find({ prospectId })
    .select('direction sender subject bodyText snippet classification sentAt receivedAt createdAt')
    .sort({ createdAt: 1, _id: 1 }).lean();
}

export async function processInboundEvent(eventId) {
  const event = await WebhookEvent.findOneAndUpdate({ _id: eventId,
    processingStatus: { $in: ['received', 'failed'] }, $expr: { $lt: ['$attempts', '$maxAttempts'] } }, {
    $set: { processingStatus: 'processing' }, $inc: { attempts: 1 }
  }, { new: true });
  if (!event) return;
  let message = event.payload.data?.object;
  if (message?.id && message?.grant_id && !message.body) {
    try { message = await fetchNylasMessage(message.grant_id, message.id).then((result) => result.data || result); }
    catch { /* Keep stop-sequence processing available with partial webhook data. */ }
  }
  if (!message || !event.type.startsWith('message.created')) {
    event.processingStatus = 'processed';
    event.processedAt = new Date();
    await event.save();
    return;
  }
  const outbound = await findRelatedOutbound(message) || await matchByMailboxAndSender(message);
  if (!outbound) return markUnmatched(event);
  const mailbox = await Mailbox.findById(outbound.mailboxId).select('email').lean();
  if ((message.from || []).some((sender) => sender.email?.toLowerCase() === mailbox?.email)) return markUnmatched(event);
  const prospect = await Prospect.findById(outbound.prospectId).select('email').lean();
  if (!(message.from || []).some((sender) => sender.email?.toLowerCase() === prospect?.email)) return markUnmatched(event);
  await saveInboundReply(event, message, outbound);
}

async function findRelatedOutbound(message) {
  if (message.thread_id) {
    const filter = { direction: 'outbound', threadId: message.thread_id };
    if (message.grant_id) filter.providerAccountId = message.grant_id;
    const related = await EmailConversation.findOne(filter).lean();
    if (related) return related;
  }
  const threadReferences = Array.isArray(message.references) ? message.references : [message.references];
  const references = [message.reply_to_message_id, message.in_reply_to, ...threadReferences].filter(Boolean);
  if (!references.length) return null;
  return EmailConversation.findOne({ direction: 'outbound', providerMessageId: { $in: references } }).lean();
}

async function matchByMailboxAndSender(message) {
  const sender = message.from?.[0]?.email?.toLowerCase();
  const recipient = message.to?.map((item) => item.email?.toLowerCase()).find(Boolean);
  if (!sender) return null;
  const mailboxFilter = message.grant_id ? { nylasGrantId: message.grant_id } : { email: recipient };
  const mailbox = await Mailbox.findOne(mailboxFilter).select('_id email').lean();
  if (!mailbox || sender === mailbox.email) return null;
  const prospect = await Prospect.findOne({ mailboxId: mailbox._id, email: sender, lastOutboundAt: { $ne: null } })
    .sort({ lastOutboundAt: -1 }).select('_id').lean();
  if (!prospect) return null;
  return EmailConversation.findOne({ prospectId: prospect._id, direction: 'outbound' }).sort({ createdAt: -1 }).lean();
}

async function saveInboundReply(event, message, outbound) {
  const rawBody = String(message.body || '');
  const isHtml = /<\/?[a-z][^>]*>/i.test(rawBody);
  const bodyHtml = isHtml ? rawBody : undefined;
  const bodyText = rawBody.replace(/<br\s*\/?\s*>/gi, '\n').replace(/<\/(p|div|li)>/gi, '\n')
    .replace(/<[^>]*>/g, '').replace(/&nbsp;/gi, ' ').trim();
  const conversation = await EmailConversation.findOneAndUpdate({ webhookEventId: event._id }, { $setOnInsert: {
    campaignId: outbound.campaignId, prospectId: outbound.prospectId, mailboxId: outbound.mailboxId,
    webhookEventId: event._id, direction: 'inbound', status: 'replied', subject: message.subject || '',
    sender: message.from?.[0]?.email || '',
    bodyHtml, bodyText, snippet: bodyText.slice(0, 240),
    providerMessageId: message.id, threadId: message.thread_id, inReplyTo: message.reply_to_message_id,
    providerAccountId: message.grant_id, classification: classifyReply(bodyText), classificationMethod: 'rules',
    classificationConfidence: 0.7, receivedAt: new Date(message.date ? message.date * 1000 : Date.now()), repliedAt: new Date()
  } }, { upsert: true, new: true });
  await Prospect.updateOne({ _id: outbound.prospectId, status: { $ne: 'replied' } }, {
    $set: { status: 'replied', repliedAt: new Date(), lastInboundAt: new Date(),
      lastEmailConversationId: conversation._id, stoppedReason: 'Prospect replied' }
  });
  await cancelProspectJobs(outbound.prospectId);
  event.processingStatus = 'processed';
  event.processedAt = new Date();
  await event.save();
}

async function markUnmatched(event) {
  event.processingStatus = 'processed';
  event.processedAt = new Date();
  await event.save();
}
