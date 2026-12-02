import os from 'node:os';
import { connectMongo } from '../infrastructure/persistence/mongo/connect.js';
import { getChannel } from '../infrastructure/queue/rabbitmq.js';
import { config } from '../config/env.config.js';
import { processSendJob } from '../modules/sending/send-worker.service.js';
import { processInboundEvent } from '../modules/conversations/conversation.service.js';
import WebhookEvent from '../modules/webhooks/webhook-event.model.js';

await connectMongo();
const channel = await getChannel();
await channel.prefetch(config.RABBITMQ_PREFETCH);
const workerId = `${os.hostname()}-${process.pid}`;

await channel.consume(config.RABBITMQ_QUEUE_SEND, (message) => consume(message, async (payload) => {
  await processSendJob(payload.sendJobId, workerId);
}));
await channel.consume(config.RABBITMQ_QUEUE_EVENTS, (message) => consume(message, async (payload) => {
  try {
    await processInboundEvent(payload.webhookEventId);
  } catch (error) {
    await WebhookEvent.updateOne({ _id: payload.webhookEventId }, {
      $set: { processingStatus: 'failed', lastError: error.message }
    });
    console.error('Webhook event processing failed', { eventId: payload.webhookEventId, message: error.message });
  }
}));
console.info('RabbitMQ worker consuming', { workerId, prefetch: config.RABBITMQ_PREFETCH });

async function consume(message, handler) {
  if (!message) return;
  try {
    const payload = JSON.parse(message.content.toString());
    await handler(payload);
    channel.ack(message);
  } catch (error) {
    console.error('Queue message failed before durable completion', { message: error.message });
    channel.nack(message, false, true);
  }
}
