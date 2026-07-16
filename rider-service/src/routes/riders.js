const express = require('express');
const { v4: uuidv4 } = require('uuid');
const db = require('../db');
const { requireAuth } = require('../auth');

const router = express.Router();
const VALID_STATUSES = ['AVAILABLE', 'BUSY', 'OFFLINE'];

// GET /api/riders (PUBLIC) - unsecured read endpoint, deliberately included
// to demonstrate secured vs unsecured access alongside order-service's
// GET /api/orders/:id.
router.get('/', (req, res) => {
  res.status(200).json(db.get('riders').value());
});

// POST /api/riders (secured) - register a new rider
router.post('/', requireAuth, (req, res) => {
  const { name, phone, vehicle } = req.body;
  if (!name || !phone || !vehicle) {
    return res.status(400).json({ error: 'name, phone, and vehicle are required' });
  }

  const rider = { id: `rider_${uuidv4()}`, name, phone, vehicle, status: 'AVAILABLE' };
  db.get('riders').push(rider).write();
  res.status(201).json(rider);
});

// PUT /api/riders/:id/status (secured) - update rider availability
router.put('/:id/status', requireAuth, (req, res) => {
  const { status } = req.body;
  if (!status || !VALID_STATUSES.includes(status)) {
    return res.status(400).json({ error: `status must be one of ${VALID_STATUSES.join(', ')}` });
  }

  const rider = db.get('riders').find({ id: req.params.id }).value();
  if (!rider) return res.status(404).json({ error: `Rider ${req.params.id} not found` });

  db.get('riders').find({ id: req.params.id }).assign({ status }).write();
  res.status(200).json(db.get('riders').find({ id: req.params.id }).value());
});

// DELETE /api/riders/:id (secured) - remove a rider
router.delete('/:id', requireAuth, (req, res) => {
  const rider = db.get('riders').find({ id: req.params.id }).value();
  if (!rider) return res.status(404).json({ error: `Rider ${req.params.id} not found` });

  db.get('riders').remove({ id: req.params.id }).write();
  res.status(200).json({ message: `Rider ${req.params.id} removed` });
});

module.exports = router;
