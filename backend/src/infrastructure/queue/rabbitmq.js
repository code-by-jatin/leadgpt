import amqp from 'amqplib';
import { config } from '../../config/env.config.js';

let connection;
let channel;
let shuttingDown = false;

export async function getChannel() {
  if (channel) return channel;
  connection = await amqp.connect(config.RABBITMQ_URL);
  connection.on('close', () => {
    connection = null;
    channel = null;
    if (!shuttingDown) process.exit(1);
  });
  channel = await connection.createConfirmChannel();
  await channel.assertExchange(config.RABBITMQ_EXCHANGE, 'direct', { durable: true });
  await channel.assertQueue(config.RABBITMQ_QUEUE_SEND, { durable: true });
  await channel.assertQueue(config.RABBITMQ_QUEUE_EVENTS, { durable: true });
  await channel.bindQueue(config.RABBITMQ_QUEUE_SEND, config.RABBITMQ_EXCHANGE, 'send');
  await channel.bindQueue(config.RABBITMQ_QUEUE_EVENTS, config.RABBITMQ_EXCHANGE, 'event');
  return channel;
}

export async function publishMessage(routingKey, payload) {
  const current = await getChannel();
  current.publish(config.RABBITMQ_EXCHANGE, routingKey, Buffer.from(JSON.stringify(payload)), {
    persistent: true, contentType: 'application/json', messageId: String(payload.sendJobId || payload.webhookEventId)
  });
  await current.waitForConfirms();
}

export async function closeRabbit() {
  shuttingDown = true;
  await channel?.close();
  await connection?.close();
}
