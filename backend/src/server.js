import app from './app.js';
import { config } from './config/env.config.js';
import { connectMongo } from './infrastructure/persistence/mongo/connect.js';
import { closeRabbit } from './infrastructure/queue/rabbitmq.js';

await connectMongo();
const server = app.listen(config.PORT, '0.0.0.0', () => console.info(`API listening on ${config.PORT}`));

async function shutdown() {
  server.close();
  await closeRabbit();
  process.exit(0);
}

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
