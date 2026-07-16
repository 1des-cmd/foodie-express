require('dotenv').config();
const express = require('express');
const cors = require('cors');

const ridersRouter = require('./routes/riders');
const dispatchRouter = require('./routes/dispatch');
const { initConsumer } = require('./queue/consumer');
const { initProducer } = require('./queue/producer');

const app = express();
app.use(cors());
app.use(express.json());

app.use((req, res, next) => {
  console.log(`[rider-service] ${req.method} ${req.originalUrl}`);
  next();
});

app.get('/health', (req, res) => res.status(200).json({ status: 'ok', service: 'rider-service' }));

app.use('/api/riders', ridersRouter);
app.use('/api/dispatch', dispatchRouter);

app.use((req, res) => {
  res.status(404).json({ error: `Route ${req.method} ${req.originalUrl} not found` });
});

app.use((err, req, res, next) => {
  console.error('[rider-service] Unhandled error:', err);
  res.status(500).json({ error: 'Internal server error' });
});

const PORT = process.env.PORT || 4002;

Promise.all([initProducer(), initConsumer()])
  .catch((err) => console.error('[rider-service] Messaging init failed:', err.message))
  .finally(() => {
    app.listen(PORT, () => {
      console.log(`[rider-service] listening on http://localhost:${PORT}`);
    });
  });
