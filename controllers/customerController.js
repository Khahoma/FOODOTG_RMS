/**
 * Customer authentication, profile, and order controllers.
 * Exports:
 *   router          -> mounted at /api/customer (auth/profile/orders)
 *   storefrontRouter -> mounted at /api (public storefront endpoints)
 */

const jwt = require('jsonwebtoken');
const bcrypt = require('bcrypt');
const { mGet, mRun, mAll, getRestaurantDb, rAll } = require('../middleware/db');
const { authenticateCustomer } = require('../middleware/auth');
const { upload } = require('../middleware/upload');
const { generateOTP, sendSMS, sendEmail, isSMSConfigured, isEmailConfigured } = require('../utils/notify');
const { haversineDistance, formatDistance } = require('../utils/haversine');
const express = require('express');

const router = express.Router();
const storefrontRouter = express.Router();

const OTP_TTL_MINUTES = 5;
const OTP_MAX_ATTEMPTS = 5;

// ---------------------------------------------------------------------------
// OTP helpers
// ---------------------------------------------------------------------------

/** Create an OTP row and send it through the right channel. */
async function issueOTP(identifier, channel, purpose, customerId = null) {
  const code = generateOTP();
  const expiresAt = new Date(Date.now() + OTP_TTL_MINUTES * 60 * 1000).toISOString();

  // Invalidate previous unverified OTPs for the same identifier+purpose
  await mRun(
    `UPDATE otp_verifications SET is_verified = -1
     WHERE identifier = ? AND purpose = ? AND is_verified = 0`,
    [identifier, purpose]
  );

  const result = await mRun(
    `INSERT INTO otp_verifications (identifier, channel, purpose, otp_code, customer_id, expires_at)
     VALUES (?, ?, ?, ?, ?, ?)`,
    [identifier, channel, purpose, code, customerId, expiresAt]
  );

  const message = `${code} is your FoodOTG verification code. Valid for ${OTP_TTL_MINUTES} minutes. Do not share it.`;

  let sendResult;
  if (channel === 'phone') {
    sendResult = await sendSMS(identifier, message);
  } else {
    sendResult = await sendEmail(
      identifier,
      'Your FoodOTG verification code',
      `<p>Your FoodOTG verification code is <strong>${code}</strong>.</p><p>It expires in ${OTP_TTL_MINUTES} minutes.</p>`
    );
  }

  return { otpId: result.lastID, sendResult, code };
}

/** Verify an OTP. Marks the row verified on success. */
async function verifyOTP(identifier, purpose, code) {
  const row = await mGet(
    `SELECT * FROM otp_verifications
     WHERE identifier = ? AND purpose = ? AND is_verified = 0
     ORDER BY id DESC LIMIT 1`,
    [identifier, purpose]
  );

  if (!row) return { valid: false, reason: 'No OTP pending. Request a new code.' };
  if (row.attempts >= OTP_MAX_ATTEMPTS) {
    return { valid: false, reason: 'Too many attempts. Request a new code.' };
  }
  if (new Date(row.expires_at) < new Date()) {
    return { valid: false, reason: 'OTP expired. Request a new code.' };
  }
  if (row.otp_code !== String(code).trim()) {
    await mRun(`UPDATE otp_verifications SET attempts = attempts + 1 WHERE id = ?`, [row.id]);
    return { valid: false, reason: 'Invalid OTP' };
  }

  await mRun(`UPDATE otp_verifications SET is_verified = 1 WHERE id = ?`, [row.id]);
  return { valid: true, customerId: row.customer_id };
}

function signCustomerToken(user) {
  return jwt.sign(
    { customerId: user.id, role: 'customer', name: user.name, phone: user.phone, email: user.email },
    process.env.JWT_SECRET || 'your_super_secret_key_change_this',
    { expiresIn: '7d' }
  );
}

// ---------------------------------------------------------------------------
// Auth
// ---------------------------------------------------------------------------

/**
 * POST /api/customer/request-otp
 * Body: { phoneOrEmail, purpose: 'signup'|'login' }
 */
router.post('/request-otp', async (req, res) => {
  try {
    const { phoneOrEmail, purpose = 'login', channel: explicitChannel } = req.body;
    if (!phoneOrEmail) return res.status(400).json({ error: 'Phone or email required' });

    const isEmailInput = phoneOrEmail.includes('@');
    const isEmailConfiguredAvailable = isEmailConfigured();
    const isSMSConfiguredAvailable = isSMSConfigured();

    // Channel selection logic:
    // 1. Email is preferred when SMTP configured (free channel)
    // 2. User must provide email address for email OTP
    // 3. SMS is fallback when no email input but SMS configured
    let channel, identifier, cleanPhone;
    if (isEmailInput) {
      // User provided email - use email channel
      channel = 'email';
      identifier = phoneOrEmail;
      cleanPhone = null;
    } else if (isEmailConfiguredAvailable) {
      // SMTP configured, prefer email - but user gave phone
      // Return error asking for email instead of charging SMS
      return res.json({
        success: false,
        message: 'Email preferred for free OTP delivery. Please provide an email address instead.',
        useEmail: true
      });
    } else if (isSMSConfiguredAvailable) {
      // SMS available as fallback
      channel = 'phone';
      identifier = phoneOrEmail.replace(/\D/g, '');
      cleanPhone = identifier;
    } else {
      // Mock mode - use input type
      channel = isEmailInput ? 'email' : 'phone';
      identifier = isEmailInput ? phoneOrEmail : phoneOrEmail.replace(/\D/g, '');
      cleanPhone = channel === 'phone' ? identifier : null;
    }

    const existing = await mGet(
      `SELECT id FROM customers WHERE ${channel === 'email' ? 'email = ?' : 'phone = ?'}`,
      [identifier]
    );

    if (purpose === 'signup' && existing) {
      return res.status(409).json({ error: 'Account already exists. Please login.' });
    }
    if (purpose === 'login' && !existing) {
      return res.status(404).json({ error: 'No account found. Please sign up first.' });
    }

    const { sendResult } = await issueOTP(
      identifier,
      channel,
      purpose === 'signup' ? 'signup' : 'login',
      existing ? existing.id : null
    );

    res.json({
      success: true,
      message: `OTP sent via ${channel}`,
      mode: sendResult.status, // 'mock' in dev — the code prints on the server console
    });
  } catch (err) {
    console.error('request-otp error:', err);
    res.status(500).json({ error: err.message });
  }
});

/**
 * POST /api/customer/signup
 * Body: { name, phone, email, otp, password?, address?, pincode?, lat?, lng? }
 */
router.post('/signup', async (req, res) => {
  try {
    const { name, phone, email, otp, password, address, pincode, lat, lng, skipOtp } = req.body;
    if (!name || !phone || !email) {
      return res.status(400).json({ error: 'Name, phone, email are required' });
    }

    const cleanPhone = phone.replace(/\D/g, '');

    // OTP verification only required when not in skip mode
    if (!skipOtp) {
      if (!otp) {
        return res.status(400).json({ error: 'OTP is required (or set skipOtp=true for testing)' });
      }
      const verify = await verifyOTP(cleanPhone, 'signup', otp);
      if (!verify.valid) return res.status(401).json({ error: verify.reason });
    }

    const dup = await mGet(`SELECT id FROM customers WHERE phone = ? OR email = ?`, [cleanPhone, email]);
    if (dup) return res.status(409).json({ error: 'Phone or email already registered' });

    const password_hash = password ? await bcrypt.hash(password, 10) : null;

    const result = await mRun(
      `INSERT INTO customers (name, phone, email, password_hash, address, pincode, lat, lng)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [name, cleanPhone, email, password_hash, address || null, pincode || null, lat ?? null, lng ?? null]
    );

    const user = { id: result.lastID, name, phone: cleanPhone, email };
    res.json({ success: true, token: signCustomerToken(user), customer: user });
  } catch (err) {
    console.error('signup error:', err);
    res.status(500).json({ error: err.message });
  }
});

/** POST /api/customer/login — Body: { phoneOrEmail, otp, skipOtp? } */
router.post('/login', async (req, res) => {
  try {
    const { phoneOrEmail, otp, skipOtp } = req.body;
    if (!phoneOrEmail) {
      return res.status(400).json({ error: 'Phone/email required' });
    }

    const isEmail = phoneOrEmail.includes('@');
    const identifier = isEmail ? phoneOrEmail : phoneOrEmail.replace(/\D/g, '');

    // OTP verification only required when not in skip mode
    if (!skipOtp) {
      if (!otp) {
        return res.status(400).json({ error: 'OTP is required (or set skipOtp=true for testing)' });
      }
      const verify = await verifyOTP(identifier, 'login', otp);
      if (!verify.valid) return res.status(401).json({ error: verify.reason });
    }

    const user = await mGet(
      `SELECT * FROM customers WHERE ${isEmail ? 'email = ?' : 'phone = ?'}`,
      [identifier]
    );
    if (!user) return res.status(404).json({ error: 'Account not found' });

    res.json({
      success: true,
      token: signCustomerToken(user),
      customer: { id: user.id, name: user.name, phone: user.phone, email: user.email },
    });
  } catch (err) {
    console.error('login error:', err);
    res.status(500).json({ error: err.message });
  }
});

// ---------------------------------------------------------------------------
// Profile (protected)
// ---------------------------------------------------------------------------

router.get('/profile', authenticateCustomer, async (req, res) => {
  try {
    const user = await mGet(
      `SELECT id, name, phone, email, profile_picture, address, pincode, lat, lng, whatsapp_opt_in, created_at
       FROM customers WHERE id = ?`,
      [req.customerId]
    );
    if (!user) return res.status(404).json({ error: 'Customer not found' });
    res.json({ success: true, customer: user });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

/**
 * PUT /api/customer/profile
 * Free fields: name, address, pincode, lat, lng, whatsapp_opt_in.
 * Protected fields (phone/email) require a verified change OTP:
 *   1. POST /api/customer/profile/request-change { field, value }
 *   2. PUT  /api/customer/profile { phone|email, change_otp }
 */
router.put('/profile', authenticateCustomer, async (req, res) => {
  try {
    const { name, address, pincode, lat, lng, whatsapp_opt_in, phone, email, change_otp } = req.body;

    // --- Protected fields ---
    if (phone !== undefined || email !== undefined) {
      if (!change_otp) {
        return res.status(400).json({
          error: 'Changing phone/email requires OTP verification. Call /api/customer/profile/request-change first.',
        });
      }

      if (phone !== undefined) {
        const cleanPhone = phone.replace(/\D/g, '');
        const verify = await verifyOTP(cleanPhone, 'update_phone', change_otp);
        if (!verify.valid) return res.status(401).json({ error: `Phone update failed: ${verify.reason}` });
        const dup = await mGet(`SELECT id FROM customers WHERE phone = ? AND id != ?`, [cleanPhone, req.customerId]);
        if (dup) return res.status(409).json({ error: 'Phone already in use by another account' });
        await mRun(`UPDATE customers SET phone = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?`, [cleanPhone, req.customerId]);
      }

      if (email !== undefined) {
        const verify = await verifyOTP(email, 'update_email', change_otp);
        if (!verify.valid) return res.status(401).json({ error: `Email update failed: ${verify.reason}` });
        const dup = await mGet(`SELECT id FROM customers WHERE email = ? AND id != ?`, [email, req.customerId]);
        if (dup) return res.status(409).json({ error: 'Email already in use by another account' });
        await mRun(`UPDATE customers SET email = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?`, [email, req.customerId]);
      }
    }

    // --- Free fields ---
    const sets = [];
    const params = [];
    if (name !== undefined) { sets.push('name = ?'); params.push(name); }
    if (address !== undefined) { sets.push('address = ?'); params.push(address); }
    if (pincode !== undefined) { sets.push('pincode = ?'); params.push(pincode); }
    if (lat !== undefined) { sets.push('lat = ?'); params.push(lat); }
    if (lng !== undefined) { sets.push('lng = ?'); params.push(lng); }
    if (whatsapp_opt_in !== undefined) { sets.push('whatsapp_opt_in = ?'); params.push(whatsapp_opt_in ? 1 : 0); }

    if (sets.length > 0) {
      sets.push('updated_at = CURRENT_TIMESTAMP');
      params.push(req.customerId);
      await mRun(`UPDATE customers SET ${sets.join(', ')} WHERE id = ?`, params);
    }

    const updated = await mGet(
      `SELECT id, name, phone, email, profile_picture, address, pincode, lat, lng, whatsapp_opt_in FROM customers WHERE id = ?`,
      [req.customerId]
    );
    res.json({ success: true, customer: updated });
  } catch (err) {
    console.error('profile update error:', err);
    res.status(500).json({ error: err.message });
  }
});

/** POST /api/customer/profile/request-change — Body: { field: 'phone'|'email', value } */
router.post('/profile/request-change', authenticateCustomer, async (req, res) => {
  try {
    const { field, value } = req.body;
    if (!['phone', 'email'].includes(field) || !value) {
      return res.status(400).json({ error: "field must be 'phone' or 'email', value required" });
    }

    const channel = field === 'phone' ? 'phone' : 'email';
    const identifier = field === 'phone' ? value.replace(/\D/g, '') : value;

    const dup = await mGet(
      `SELECT id FROM customers WHERE ${field} = ? AND id != ?`,
      [identifier, req.customerId]
    );
    if (dup) return res.status(409).json({ error: `That ${field} is already in use` });

    const { sendResult } = await issueOTP(identifier, channel, `update_${field}`, req.customerId);
    res.json({ success: true, message: `OTP sent to new ${field}`, mode: sendResult.status });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

/** POST /api/customer/profile/picture — multipart form, field 'image' */
router.post('/profile/picture', authenticateCustomer, upload.single('image'), async (req, res) => {
  try {
    if (!req.file) return res.status(400).json({ error: 'No file uploaded' });
    const url = `/uploads/${req.file.filename}`;
    await mRun(`UPDATE customers SET profile_picture = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?`, [
      url,
      req.customerId,
    ]);
    res.json({ success: true, profile_picture: url });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ---------------------------------------------------------------------------
// Orders (protected)
// ---------------------------------------------------------------------------

router.get('/orders', authenticateCustomer, async (req, res) => {
  try {
    const orders = await mAll(
      `SELECT * FROM customer_orders WHERE customer_id = ? ORDER BY created_at DESC`,
      [req.customerId]
    );
    res.json({ success: true, orders });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.post('/orders', authenticateCustomer, async (req, res) => {
  try {
    const { total, items, restaurantId, delivery_address } = req.body;
    if (!total || !items || !Array.isArray(items) || items.length === 0) {
      return res.status(400).json({ error: 'total and items[] are required' });
    }

    // Only ONLINE restaurants accept orders
    if (restaurantId) {
      const rest = await mGet(`SELECT is_online FROM restaurants WHERE id = ?`, [restaurantId]);
      if (!rest) return res.status(404).json({ error: 'Restaurant not found' });
      if (!rest.is_online) {
        return res.status(409).json({ error: 'This restaurant is currently offline and not accepting orders' });
      }
    }

    const customer = await mGet(`SELECT address FROM customers WHERE id = ?`, [req.customerId]);
    const address = delivery_address || customer?.address || '';

    const result = await mRun(
      `INSERT INTO customer_orders (customer_id, total, restaurant_id, status, items, delivery_address, order_type, payment_method, billed_by)
       VALUES (?, ?, ?, 'pending', ?, ?, 'online', ?, ?)`,
      [req.customerId, total, restaurantId || null, JSON.stringify(items), address, 'online', 'Customer']
    );

    res.json({ success: true, orderId: result.lastID });
  } catch (err) {
    console.error('order error:', err);
    res.status(500).json({ error: err.message });
  }
});

// ---------------------------------------------------------------------------
// Public storefront endpoints (no auth)
// ---------------------------------------------------------------------------

/**
 * GET /api/storefront/restaurants?lat=&lng=
 * All restaurants with Haversine distance from the given coordinates,
 * online first, then nearest-first.
 */
storefrontRouter.get('/storefront/restaurants', async (req, res) => {
  try {
    const lat = parseFloat(req.query.lat);
    const lng = parseFloat(req.query.lng);
    const hasCoords = !Number.isNaN(lat) && !Number.isNaN(lng);

    const restaurants = await mAll(
      `SELECT id, restaurant_name, logo_url, is_online, lat, lng, address FROM restaurants`
    );

    const withDistance = restaurants.map((r) => {
      const dist = hasCoords && r.lat != null && r.lng != null ? haversineDistance(lat, lng, r.lat, r.lng) : null;
      return {
        id: r.id,
        name: r.restaurant_name,
        logo_url: r.logo_url,
        is_online: !!r.is_online,
        address: r.address,
        distance_km: dist,
        distance_label: formatDistance(dist),
      };
    });

    withDistance.sort((a, b) => {
      if (a.is_online !== b.is_online) return a.is_online ? -1 : 1;
      if (a.distance_km === null && b.distance_km === null) return a.name.localeCompare(b.name);
      if (a.distance_km === null) return 1;
      if (b.distance_km === null) return -1;
      return a.distance_km - b.distance_km;
    });

    res.json({ success: true, restaurants: withDistance });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

/**
 * GET /api/storefront/restaurant/:id/menu
 * AVAILABLE items + OVER items listed separately for grey-out UI.
 */
storefrontRouter.get('/storefront/restaurant/:id/menu', async (req, res) => {
  try {
    const restId = req.params.id;
    const rest = await mGet(
      `SELECT id, restaurant_name, is_online, db_file_path FROM restaurants WHERE id = ?`,
      [restId]
    );
    if (!rest) return res.status(404).json({ error: 'Restaurant not found' });

    const db = getRestaurantDb(rest.db_file_path);
    const available = await rAll(
      db,
      `SELECT id, name, category, price, tax_rate, diet_type, image_url FROM menu WHERE status = 'AVAILABLE' ORDER BY category, name`
    );
    const over = await rAll(
      db,
      `SELECT id, name, category, price, tax_rate, diet_type, image_url FROM menu WHERE status = 'OVER' ORDER BY category, name`
    );

    res.json({
      success: true,
      restaurant: { id: rest.id, name: rest.restaurant_name, is_online: !!rest.is_online },
      available,
      over,
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

module.exports = { router, storefrontRouter };
