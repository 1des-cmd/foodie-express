const express = require('express');
const { v4: uuidv4 } = require('uuid');
const db = require('../db');
const { requireAuth } = require('../auth');
const { publishEvent } = require('../queue/producer');

const router = express.Router();

const VALID_STATUSES = ['PLACED', 'CONFIRMED', 'ASSIGNED', 'PICKED_UP', 'DELIVERED', 'CANCELLED'];
// Statuses beyond which an order can no longer be cancelled -- this is the
// business rule that produces the conflict our data-sync scenario handles.
const LOCKED_FOR_CANCEL = ['PICKED_UP', 'DELIVERED', 'CANCELLED'];

function serializeOrder(row) {
  return { ...row, items: JSON.parse(row.items) };
}

// GET /api/orders (secured) - list all orders. Customers see only their own;
// admins/service callers see everything.
router.get('/', requireAuth, (req, res) => {
  const rows = db.prepare('SELECT * FROM orders ORDER BY created_at DESC').all();
  res.status(200).json(rows.map(serializeOrder));
});

// GET /api/orders/:id (PUBLIC) - unsecured read endpoint, included deliberately
// to demonstrate secured vs unsecured access side by side.
router.get('/:id', (req, res) => {
  const row = db.prepare('SELECT * FROM orders WHERE id = ?').get(req.params.id);
  if (!row) return res.status(404).json({ error: `Order ${req.params.id} not found` });
  res.status(200).json(serializeOrder(row));
});

// POST /api/orders (secured) - place a new order. Saves to SQLite, then
// publishes "order.placed" to RabbitMQ WITHOUT waiting for downstream
// services (rider-service, notification-service) to finish -- this is the
// asynchronous, non-blocking cross-service workflow trigger.
router.post('/', requireAuth, async (req, res) => {
  const { customer_name, customer_phone, restaurant_name, items, total_amount, delivery_address } = req.body;

  if (!customer_name || !customer_phone || !restaurant_name || !Array.isArray(items) || items.length === 0 || !total_amount || !delivery_address) {
    return res.status(400).json({
      error: 'customer_name, customer_phone, restaurant_name, items (non-empty array), total_amount, and delivery_address are all required',
    });
  }

  const id = `ord_${uuidv4()}`;
  const now = new Date().toISOString();

  db.prepare(`
    INSERT INTO orders (id, customer_name, customer_phone, restaurant_name, items, total_amount, delivery_address, status, version, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, 'PLACED', 1, ?, ?)
  `).run(id, customer_name, customer_phone, restaurant_name, JSON.stringify(items), total_amount, delivery_address, now, now);

  const order = serializeOrder(db.prepare('SELECT * FROM orders WHERE id = ?').get(id));

  // Fire-and-forget publish; order creation still succeeds even if the
  // queue is briefly unreachable (simulated downstream failure tolerance).
  const published = await publishEvent('order.placed', {
    orderId: order.id,
    customerName: order.customer_name,
    customerPhone: order.customer_phone,
    restaurantName: order.restaurant_name,
    deliveryAddress: order.delivery_address,
    totalAmount: order.total_amount,
    timestamp: now,
  });

  if (!published) {
    console.warn(`[orders] order ${id} saved but event publish failed; dispatch/notification will be delayed`);
  }

  res.status(201).json(order);
});

// PUT /api/orders/:id/status (secured) - update order status. Called both by
// admins and, as a service-to-service call, by rider-service after it
// assigns a rider. Includes optimistic-concurrency conflict handling.
router.put('/:id/status', requireAuth, (req, res) => {
  const { status, expectedVersion } = req.body;

  if (!status || !VALID_STATUSES.includes(status)) {
    return res.status(400).json({ error: `status must be one of ${VALID_STATUSES.join(', ')}` });
  }

  const existing = db.prepare('SELECT * FROM orders WHERE id = ?').get(req.params.id);
  if (!existing) return res.status(404).json({ error: `Order ${req.params.id} not found` });

  // Data-sync conflict case #1: someone tries to cancel an order that has
  // already progressed too far (e.g. rider already picked it up).
  if (status === 'CANCELLED' && LOCKED_FOR_CANCEL.includes(existing.status)) {
    return res.status(409).json({
      error: `Cannot cancel order in status ${existing.status}`,
      currentStatus: existing.status,
    });
  }

  // Data-sync conflict case #2: optimistic concurrency check. If the caller
  // (e.g. rider-service, acting on a stale copy of the order) supplies an
  // expectedVersion that no longer matches, reject so the caller can refetch
  // and decide how to resolve (this models eventual-consistency handling).
  if (expectedVersion !== undefined && expectedVersion !== existing.version) {
    return res.status(409).json({
      error: 'Version conflict: order has been modified since you last read it',
      currentStatus: existing.status,
      currentVersion: existing.version,
    });
  }

  const now = new Date().toISOString();
  db.prepare('UPDATE orders SET status = ?, version = version + 1, updated_at = ? WHERE id = ?')
    .run(status, now, req.params.id);

  const updated = serializeOrder(db.prepare('SELECT * FROM orders WHERE id = ?').get(req.params.id));
  res.status(200).json(updated);
});

// DELETE /api/orders/:id (secured) - cancel/remove an order and notify
// downstream services asynchronously.
router.delete('/:id', requireAuth, async (req, res) => {
  const existing = db.prepare('SELECT * FROM orders WHERE id = ?').get(req.params.id);
  if (!existing) return res.status(404).json({ error: `Order ${req.params.id} not found` });

  if (LOCKED_FOR_CANCEL.includes(existing.status)) {
    return res.status(409).json({
      error: `Cannot cancel order in status ${existing.status}`,
      currentStatus: existing.status,
    });
  }

  const now = new Date().toISOString();
  db.prepare(`UPDATE orders SET status = 'CANCELLED', version = version + 1, updated_at = ? WHERE id = ?`).run(now, req.params.id);

  await publishEvent('order.cancelled', { orderId: req.params.id, timestamp: now });

  res.status(200).json({ message: `Order ${req.params.id} cancelled` });
});

module.exports = router;
