const express = require('express');
const db = require('../db');
const { requireAuth } = require('../auth');

const router = express.Router();

// GET /api/dispatch/:orderId (secured) - look up dispatch/rider assignment
// status for a given order. Used by the frontend/Postman to verify the
// end-to-end async workflow actually completed.
router.get('/:orderId', requireAuth, (req, res) => {
  const dispatch = db.get('dispatches').find({ orderId: req.params.orderId }).value();
  if (!dispatch) {
    return res.status(404).json({ error: `No dispatch found for order ${req.params.orderId}` });
  }
  res.status(200).json(dispatch);
});

module.exports = router;
