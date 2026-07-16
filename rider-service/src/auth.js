const jwt = require('jsonwebtoken');

// Rider Service trusts tokens issued by Order Service's /api/auth/login
// (both services share JWT_SECRET) -- a single sign-on style setup common
// in microservice architectures, avoiding duplicated login logic.
function requireAuth(req, res, next) {
  const authHeader = req.header('Authorization') || '';
  const [scheme, token] = authHeader.split(' ');

  if (scheme !== 'Bearer' || !token) {
    return res.status(401).json({ error: 'Missing or malformed Authorization header' });
  }

  try {
    req.user = jwt.verify(token, process.env.JWT_SECRET);
    return next();
  } catch (err) {
    return res.status(403).json({ error: 'Invalid or expired token' });
  }
}

module.exports = { requireAuth };
