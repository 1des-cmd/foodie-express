require('dotenv').config();
const { initConsumer } = require('./queue/consumer');

console.log('[notification-service] starting...');

initConsumer().catch((err) => {
  console.error('[notification-service] Failed to start consumer:', err.message);
  process.exit(1);
});
