const amqp = require('amqplib');

let channel = null;

// Connects once and reuses the channel. If RabbitMQ is briefly unavailable,
// publish() below fails gracefully rather than crashing the API request.
async function initProducer() {
  try {
    const conn = await amqp.connect(process.env.RABBITMQ_URL || 'amqp://localhost:5672');
    channel = await conn.createChannel();
    await channel.assertExchange(process.env.EXCHANGE_NAME || 'food_delivery', 'topic', {
      durable: true,
    });
    console.log('[producer] Connected to RabbitMQ, exchange ready');

    conn.on('close', () => {
      console.error('[producer] RabbitMQ connection closed, will retry on next publish');
      channel = null;
    });
  } catch (err) {
    console.error('[producer] Failed to connect to RabbitMQ:', err.message);
    channel = null;
  }
}

// Publishes an event onto the topic exchange. Returns true/false so the
// caller (route handler) can decide how to respond if messaging is down
// -- this is the "simulated downstream failure" handling point.
async function publishEvent(routingKey, payload) {
  if (!channel) {
    await initProducer();
  }
  if (!channel) {
    console.error('[producer] Cannot publish, no channel available:', routingKey);
    return false;
  }

  const buffer = Buffer.from(JSON.stringify(payload));
  const ok = channel.publish(process.env.EXCHANGE_NAME || 'food_delivery', routingKey, buffer, {
    persistent: true,
    contentType: 'application/json',
  });
  console.log(`[producer] Published "${routingKey}"`, payload);
  return ok;
}

module.exports = { initProducer, publishEvent };
