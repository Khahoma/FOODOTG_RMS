/**
 * Admin controllers: AD banners CRUD + WhatsApp templates & logs.
 * All routes require authenticateAdmin middleware.
 */

const express = require('express');
const bcrypt = require('bcrypt');
const jwt = require('jsonwebtoken');
const { upload } = require('../middleware/upload');
const { mGet, mAll, mRun, masterDb } = require('../middleware/db');
const { authenticateAdmin } = require('../middleware/auth');
const { sendWhatsAppMessage, renderTemplate } = require('../utils/whatsapp');

const router = express.Router();

// Public: admin login (must be registered before the auth gate below)
router.post('/login', (req, res) => {
  const { username, password } = req.body;
  masterDb.get('SELECT * FROM admin_users WHERE username = ?', [username], async (err, admin) => {
    if (err) return res.status(500).json({ error: err.message });
    if (!admin) return res.status(401).json({ error: 'Invalid admin credentials' });
    const match = await bcrypt.compare(password, admin.password_hash);
    if (!match) return res.status(401).json({ error: 'Invalid admin credentials' });
    const token = jwt.sign(
      { role: 'superadmin', username: admin.username },
      process.env.JWT_SECRET || 'your_super_secret_key_change_this',
      { expiresIn: '24h' }
    );
    res.json({ success: true, token });
  });
});

// Everything below requires a superadmin token
router.use(authenticateAdmin);

// ---------------------------------------------------------------------------
// AD Banners
// ---------------------------------------------------------------------------

/** GET /admin/api/banners — list all banners, sorted by sort_order. */
router.get('/banners', async (req, res) => {
  try {
    const banners = await mAll(`SELECT * FROM ad_banners ORDER BY sort_order ASC, id ASC`);
    res.json({ success: true, banners });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

/** POST /admin/api/banners — create a banner (multipart with image OR json with image_url). */
router.post('/banners', upload.single('image'), async (req, res) => {
  try {
    const { title, alt_text, link_url, sort_order, is_active, start_at, end_at } = req.body;
    const image_url = req.file ? `/uploads/${req.file.filename}` : req.body.image_url;

    if (!image_url) return res.status(400).json({ error: 'Banner image is required (upload a file or pass image_url)' });

    const result = await mRun(
      `INSERT INTO ad_banners (image_url, title, alt_text, link_url, sort_order, is_active, start_at, end_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        image_url,
        title || null,
        alt_text || title || null,
        link_url || null,
        parseInt(sort_order) || 0,
        is_active === '0' || is_active === 'false' ? 0 : 1,
        start_at || null,
        end_at || null,
      ]
    );

    const banner = await mGet(`SELECT * FROM ad_banners WHERE id = ?`, [result.lastID]);
    res.json({ success: true, banner });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

/** PUT /admin/api/banners/:id — update banner fields (multipart image optional). */
router.put('/banners/:id', upload.single('image'), async (req, res) => {
  try {
    const id = req.params.id;
    const existing = await mGet(`SELECT * FROM ad_banners WHERE id = ?`, [id]);
    if (!existing) return res.status(404).json({ error: 'Banner not found' });

    const image_url = req.file ? `/uploads/${req.file.filename}` : req.body.image_url || existing.image_url;

    await mRun(
      `UPDATE ad_banners SET image_url = ?, title = ?, alt_text = ?, link_url = ?, sort_order = ?, is_active = ?, start_at = ?, end_at = ?
       WHERE id = ?`,
      [
        image_url,
        req.body.title !== undefined ? req.body.title : existing.title,
        req.body.alt_text !== undefined ? req.body.alt_text : existing.alt_text,
        req.body.link_url !== undefined ? req.body.link_url : existing.link_url,
        req.body.sort_order !== undefined ? parseInt(req.body.sort_order) || 0 : existing.sort_order,
        req.body.is_active !== undefined ? (req.body.is_active === '1' || req.body.is_active === 'true' ? 1 : 0) : existing.is_active,
        req.body.start_at !== undefined ? req.body.start_at || null : existing.start_at,
        req.body.end_at !== undefined ? req.body.end_at || null : existing.end_at,
        id,
      ]
    );

    const banner = await mGet(`SELECT * FROM ad_banners WHERE id = ?`, [id]);
    res.json({ success: true, banner });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

/** PATCH /admin/api/banners/:id/toggle — flip is_active. */
router.patch('/banners/:id/toggle', async (req, res) => {
  try {
    const banner = await mGet(`SELECT is_active FROM ad_banners WHERE id = ?`, [req.params.id]);
    if (!banner) return res.status(404).json({ error: 'Banner not found' });
    await mRun(`UPDATE ad_banners SET is_active = ? WHERE id = ?`, [banner.is_active ? 0 : 1, req.params.id]);
    const updated = await mGet(`SELECT * FROM ad_banners WHERE id = ?`, [req.params.id]);
    res.json({ success: true, banner: updated });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

/** PUT /admin/api/banners/reorder — body: { order: [id1, id2, ...] }. */
router.put('/banners/reorder', async (req, res) => {
  try {
    const { order } = req.body;
    if (!Array.isArray(order)) return res.status(400).json({ error: 'order array required' });

    for (let i = 0; i < order.length; i++) {
      await mRun(`UPDATE ad_banners SET sort_order = ? WHERE id = ?`, [i, order[i]]);
    }
    const banners = await mAll(`SELECT * FROM ad_banners ORDER BY sort_order ASC, id ASC`);
    res.json({ success: true, banners });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

/** DELETE /admin/api/banners/:id */
router.delete('/banners/:id', async (req, res) => {
  try {
    await mRun(`DELETE FROM ad_banners WHERE id = ?`, [req.params.id]);
    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ---------------------------------------------------------------------------
// WhatsApp Templates
// ---------------------------------------------------------------------------

/** GET /admin/api/whatsapp/templates */
router.get('/whatsapp/templates', async (req, res) => {
  try {
    const templates = await mAll(`SELECT * FROM whatsapp_templates ORDER BY id ASC`);
    res.json({ success: true, templates });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

/** POST /admin/api/whatsapp/templates */
router.post('/whatsapp/templates', async (req, res) => {
  try {
    const { name, body, trigger_time, is_active } = req.body;
    if (!name || !body) return res.status(400).json({ error: 'name and body are required' });

    const result = await mRun(
      `INSERT INTO whatsapp_templates (name, body, trigger_time, is_active) VALUES (?, ?, ?, ?)`,
      [name, body, trigger_time || null, is_active === 0 ? 0 : 1]
    );
    const template = await mGet(`SELECT * FROM whatsapp_templates WHERE id = ?`, [result.lastID]);
    res.json({ success: true, template });
  } catch (err) {
    if (/UNIQUE/.test(err.message)) return res.status(409).json({ error: 'Template name already exists' });
    res.status(500).json({ error: err.message });
  }
});

/** PUT /admin/api/whatsapp/templates/:id */
router.put('/whatsapp/templates/:id', async (req, res) => {
  try {
    const existing = await mGet(`SELECT * FROM whatsapp_templates WHERE id = ?`, [req.params.id]);
    if (!existing) return res.status(404).json({ error: 'Template not found' });

    await mRun(
      `UPDATE whatsapp_templates SET name = ?, body = ?, trigger_time = ?, is_active = ? WHERE id = ?`,
      [
        req.body.name !== undefined ? req.body.name : existing.name,
        req.body.body !== undefined ? req.body.body : existing.body,
        req.body.trigger_time !== undefined ? req.body.trigger_time : existing.trigger_time,
        req.body.is_active !== undefined ? (req.body.is_active ? 1 : 0) : existing.is_active,
        req.params.id,
      ]
    );
    const template = await mGet(`SELECT * FROM whatsapp_templates WHERE id = ?`, [req.params.id]);
    res.json({ success: true, template });
  } catch (err) {
    if (/UNIQUE/.test(err.message)) return res.status(409).json({ error: 'Template name already exists' });
    res.status(500).json({ error: err.message });
  }
});

/** DELETE /admin/api/whatsapp/templates/:id */
router.delete('/whatsapp/templates/:id', async (req, res) => {
  try {
    await mRun(`DELETE FROM whatsapp_templates WHERE id = ?`, [req.params.id]);
    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

/** POST /admin/api/whatsapp/templates/:id/preview — render a template with sample data. */
router.post('/whatsapp/templates/:id/preview', async (req, res) => {
  try {
    const template = await mGet(`SELECT * FROM whatsapp_templates WHERE id = ?`, [req.params.id]);
    if (!template) return res.status(404).json({ error: 'Template not found' });

    const vars = {
      customer_name: 'Asha',
      restaurant_name: 'Cafe FoodOTG',
      order_link: `${process.env.FRONTEND_URL || 'http://localhost:3001'}/customer`,
    };
    const rendered = renderTemplate(template.body, vars);
    res.json({ success: true, preview: rendered });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ---------------------------------------------------------------------------
// WhatsApp Logs
// ---------------------------------------------------------------------------

/** GET /admin/api/whatsapp/logs?limit=100 */
router.get('/whatsapp/logs', async (req, res) => {
  try {
    const limit = Math.min(parseInt(req.query.limit) || 100, 500);
    const logs = await mAll(
      `SELECT wl.*, c.name AS customer_name, c.phone AS customer_phone, wt.name AS template_name
       FROM whatsapp_logs wl
       LEFT JOIN customers c ON wl.customer_id = c.id
       LEFT JOIN whatsapp_templates wt ON wl.template_id = wt.id
       ORDER BY wl.created_at DESC LIMIT ?`,
      [limit]
    );
    res.json({ success: true, logs });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ---------------------------------------------------------------------------
// Status Logs (restaurant ONLINE/OFFLINE history)
// ---------------------------------------------------------------------------

/** GET /admin/api/status-logs?restaurant_id= */
router.get('/status-logs', async (req, res) => {
  try {
    const restId = req.query.restaurant_id;
    const logs = restId
      ? await mAll(`SELECT * FROM status_logs WHERE restaurant_id = ? ORDER BY created_at DESC LIMIT 200`, [restId])
      : await mAll(`SELECT * FROM status_logs ORDER BY created_at DESC LIMIT 200`);
    res.json({ success: true, logs });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

module.exports = router;
