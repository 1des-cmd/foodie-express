const amqp = require('amqplib');

let channel = null;

async function initProducer() {
  try {
    const conn = await amqp.connect(process.env.RABBITMQ_URL || 'amqp://localhost:5672');
    channel = await conn.createChannel();
    await channel.assertExchange(process.env.EXCHANGE_NAME || 'food_delivery', 'topic', { durable: true });
    console.log('[rider-producer] Connected to RabbitMQ, exchange ready');
    conn.on('close', () => {
      console.error('[rider-producer] RabbitMQ connection closed');
      channel = null;
    });
  } catch (err) {
    console.error('[rider-producer] Failed to connect:', err.message);
    channel = null;
  }
}

async function publishEvent(routingKey, payload) {
  if (!channel) await initProducer();
  if (!channel) {
    console.error('[rider-producer] Cannot publish, no channel:', routingKey);
    return false;
  }
  channel.publish(
    process.env.EXCHANGE_NAME || 'food_delivery',
    routingKey,
    Buffer.from(JSON.stringify(payload)),
    { persistent: true, contentType: 'application/json' }
  );
  console.log(`[rider-producer] Published "${routingKey}"`, payload);
  return true;
}

module.exports = { initProducer, publishEvent };
