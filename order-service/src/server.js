require('dotenv').config();
const express = require('express');
const cors = require('cors');

const { authRouter } = require('./auth');
const ordersRouter = require('./routes/orders');
const { initProducer } = require('./queue/producer');

const app = express();
app.use(cors());
app.use(express.json());

// Simple request log for demo/debug purposes
app.use((req, res, next) => {
  console.log(`[order-service] ${req.method} ${req.originalUrl}`);
  next();
});

app.get('/health', (req, res) => res.status(200).json({ status: 'ok', service: 'order-service' }));

app.use('/api/auth', authRouter);
app.use('/api/orders', ordersRouter);

// 404 handler
app.use((req, res) => {
  res.status(404).json({ error: `Route ${req.method} ${req.originalUrl} not found` });
});

// Central error handler (catches unexpected exceptions -> 500)
app.use((err, req, res, next) => {
  console.error('[order-service] Unhandled error:', err);
  res.status(500).json({ error: 'Internal server error' });
});

const PORT = process.env.PORT || 4001;

initProducer().finally(() => {
  app.listen(PORT, () => {
    console.log(`[order-service] listening on http://localhost:${PORT}`);
  });
});
