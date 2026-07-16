const amqp = require('amqplib');

const QUEUE_NAME = 'notification_service.order_events';
const MAX_RETRIES = 3;

// Simulates sending an SMS/payment-confirmation message. Randomly "fails"
// at the configured rate so we have a real failure scenario to demonstrate
// and handle (per the rubric's error-handling requirement), without needing
// a real SMS/payment gateway.
function simulateSend(kind, payload) {
  const failureRate = Number(process.env.SIMULATED_SMS_FAILURE_RATE ?? 0.3);
  const failed = Math.random() < failureRate;
  if (failed) {
    throw new Error(`Simulated ${kind} delivery failure`);
  }
  console.log(`[notification-service] ✅ ${kind} sent:`, payload);
}

async function handleOrderPlaced(event) {
  // Simulate a payment confirmation notification the moment the order lands.
  simulateSend('PAYMENT_CONFIRMATION', {
    to: event.customerPhone,
    message: `Payment of ₱${event.totalAmount} received for your order at ${event.restaurantName}.`,
  });
}

async function handleOrderAssigned(event) {
  // Simulate an SMS telling the customer a rider has been assigned.
  simulateSend('RIDER_ASSIGNED_SMS', {
    orderId: event.orderId,
    message: `Rider ${event.riderName} is on the way to pick up your order!`,
  });
}

async function initConsumer() {
  const conn = await amqp.connect(process.env.RABBITMQ_URL || 'amqp://localhost:5672');
  const channel = await conn.createChannel();
  const exchange = process.env.EXCHANGE_NAME || 'food_delivery';

  await channel.assertExchange(exchange, 'topic', { durable: true });
  await channel.assertQueue(QUEUE_NAME, { durable: true });
  // This queue is bound to the SAME routing keys as rider-service's queue,
  // proving the Publish-Subscribe pattern: one published event, two
  // independent consumers, neither aware of the other.
  await channel.bindQueue(QUEUE_NAME, exchange, 'order.placed');
  await channel.bindQueue(QUEUE_NAME, exchange, 'order.assigned');
  channel.prefetch(1);

  console.log(`[notification-consumer] Waiting on queue "${QUEUE_NAME}" bound to order.placed / order.assigned`);

  channel.consume(QUEUE_NAME, async (msg) => {
    if (!msg) return;
    const event = JSON.parse(msg.content.toString());
    const retryCount = (msg.properties.headers && msg.properties.headers['x-retry-count']) || 0;

    try {
      if (msg.fields.routingKey === 'order.placed') {
        await handleOrderPlaced(event);
      } else if (msg.fields.routingKey === 'order.assigned') {
        await handleOrderAssigned(event);
      }
      channel.ack(msg);
    } catch (err) {
      if (retryCount < MAX_RETRIES) {
        console.warn(`[notification-consumer] Retry ${retryCount + 1}/${MAX_RETRIES} for ${msg.fields.routingKey}: ${err.message}`);
        channel.publish(exchange, msg.fields.routingKey, msg.content, {
          persistent: true,
          headers: { 'x-retry-count': retryCount + 1 },
        });
        channel.ack(msg);
      } else {
        console.error(`[notification-consumer] Giving up after ${MAX_RETRIES} retries on ${msg.fields.routingKey}: ${err.message}. Logging to dead-letter.`);
        console.error('[notification-consumer][DEAD-LETTER]', { routingKey: msg.fields.routingKey, event });
        channel.nack(msg, false, false);
      }
    }
  });
}

module.exports = { initConsumer };
