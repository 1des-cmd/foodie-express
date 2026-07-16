const jwt = require('jsonwebtoken');
const bcrypt = require('bcryptjs');
const express = require('express');
const db = require('./db');

const router = express.Router();

// POST /api/auth/login  (public)
router.post('/login', (req, res) => {
  const { username, password } = req.body;

  if (!username || !password) {
    return res.status(400).json({ error: 'username and password are required' });
  }

  const user = db.prepare('SELECT * FROM users WHERE username = ?').get(username);
  if (!user || !bcrypt.compareSync(password, user.password_hash)) {
    return res.status(401).json({ error: 'Invalid username or password' });
  }

  const token = jwt.sign(
    { sub: user.id, username: user.username, role: user.role },
    process.env.JWT_SECRET,
    { expiresIn: '2h' }
  );

  return res.status(200).json({ token, expiresIn: '2h', role: user.role });
});

// Middleware: verifies JWT on protected (state-changing) routes.
// Also accepts an internal service key header as an alternative for
// service-to-service calls (rider-service -> order-service), which is
// a common real-world pattern alongside user JWTs.
function requireAuth(req, res, next) {
  const serviceKey = req.header('x-internal-service-key');
  if (serviceKey && process.env.INTERNAL_SERVICE_KEY && serviceKey === process.env.INTERNAL_SERVICE_KEY) {
    req.user = { username: 'rider-service', role: 'service' };
    return next();
  }

  const authHeader = req.header('Authorization') || '';
  const [scheme, token] = authHeader.split(' ');

  if (scheme !== 'Bearer' || !token) {
    return res.status(401).json({ error: 'Missing or malformed Authorization header' });
  }

  try {
    const payload = jwt.verify(token, process.env.JWT_SECRET);
    req.user = payload;
    return next();
  } catch (err) {
    return res.status(403).json({ error: 'Invalid or expired token' });
  }
}

module.exports = { authRouter: router, requireAuth };
