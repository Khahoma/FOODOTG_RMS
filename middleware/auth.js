/**
 * Authentication middleware.
 *
 * Three token audiences:
 *  - admin    : platform superadmin (role 'superadmin')
 *  - pos      : restaurant POS user (payload: id, restaurantId, dbFile, role)
 *  - customer : end customer (payload: customerId, role 'customer')
 */

const jwt = require('jsonwebtoken');

const JWT_SECRET = process.env.JWT_SECRET || 'your_super_secret_key_change_this';

function extractToken(req) {
  const header = req.headers['authorization'];
  if (!header || !header.startsWith('Bearer ')) return null;
  return header.split(' ')[1] || null;
}

/** Platform superadmin guard for /admin/api/* routes. */
function authenticateAdmin(req, res, next) {
  const token = extractToken(req);
  if (!token) {
    return res.status(401).json({ error: 'Admin authentication required. Please login to continue.' });
  }
  jwt.verify(token, JWT_SECRET, (err, decoded) => {
    if (err) return res.status(403).json({ error: 'Invalid or expired admin token' });
    if (decoded.role !== 'superadmin') {
      return res.status(403).json({ error: 'Admin access required' });
    }
    req.adminUser = decoded;
    next();
  });
}

/**
 * POS user guard. Verifies the token and attaches restaurant context.
 * Token payload carries dbFile + restaurantId so every query is scoped
 * to the caller's own restaurant.
 */
function authenticatePOS(req, res, next) {
  const token = extractToken(req);
  if (!token) {
    return res.status(401).json({ error: 'Authentication required. Please login to continue.' });
  }
  jwt.verify(token, JWT_SECRET, (err, decoded) => {
    if (err) return res.status(403).json({ error: 'Failed to authenticate token' });
    req.restaurantId = decoded.restaurantId || decoded.id;
    req.restaurantName = decoded.restaurantName;
    req.dbFile = decoded.dbFile;
    req.user = { role: decoded.role || 'operator', name: decoded.name };
    next();
  });
}

/** Customer guard for /api/customer/* and ordering routes. */
function authenticateCustomer(req, res, next) {
  const token = extractToken(req);
  if (!token) return res.status(401).json({ error: 'Authorization header required' });
  try {
    const decoded = jwt.verify(token, JWT_SECRET);
    if (decoded.role !== 'customer') {
      return res.status(403).json({ error: 'Invalid role for customer access' });
    }
    req.customer = decoded;
    req.customerId = decoded.customerId;
    next();
  } catch (err) {
    return res.status(401).json({ error: 'Invalid or expired token' });
  }
}

module.exports = {
  JWT_SECRET,
  authenticateAdmin,
  authenticatePOS,
  authenticateCustomer,
  extractToken,
};
