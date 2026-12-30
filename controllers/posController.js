/**
 * POS controllers: menu item availability state machine + restaurant status.
 * The OFFLINE -> ONLINE transition resets all items to AVAILABLE inside a
 * SQLite transaction and writes a status_logs row.
 *
 * NOTE: server.js mounts this at /pos/api. Its PUT/GET /restaurant/status
 * routes are registered BEFORE server.js's legacy inline versions so the
 * new state machine wins; legacy GET remains for old payloads via next().
 */

const express = require('express');
const { mGet, mAll, mRun, rGet, rAll, rRun, rTransaction, getRestaurantDb } = require('../middleware/db');
const { authenticatePOS } = require('../middleware/auth');

const router = express.Router();

/** Resolve the caller's restaurant database from the JWT dbFile claim. */
function resolveDb(req) {
  return getRestaurantDb(req.dbFile);
}

// ---------------------------------------------------------------------------
// Menu availability
// ---------------------------------------------------------------------------

/** GET /pos/api/availability — all items with their current status. */
router.get('/availability', authenticatePOS, async (req, res) => {
  try {
    const db = resolveDb(req);
    const items = await rAll(db, `SELECT id, name, category, price, diet_type, image_url, status FROM menu ORDER BY category, name`);
    res.json({ success: true, items });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

/**
 * PATCH /pos/api/availability/:itemId
 * Body: { status: 'AVAILABLE' | 'OVER' }
 */
router.patch('/availability/:itemId', authenticatePOS, async (req, res) => {
  try {
    const { status } = req.body;
    if (!['AVAILABLE', 'OVER'].includes(status)) {
      return res.status(400).json({ error: "status must be 'AVAILABLE' or 'OVER'" });
    }
    const db = resolveDb(req);
    const result = await rRun(db, `UPDATE menu SET status = ? WHERE id = ?`, [status, req.params.itemId]);
    if (result.changes === 0) return res.status(404).json({ error: 'Menu item not found' });

    const item = await rGet(db, `SELECT id, name, status FROM menu WHERE id = ?`, [req.params.itemId]);
    res.json({ success: true, item });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

/**
 * PUT /pos/api/restaurant/status
 * Body: { is_online: 0|1 }
 *
 * CRITICAL RULE: OFFLINE -> ONLINE runs in a SQLite transaction that
 * (1) resets every menu item to AVAILABLE and (2) logs the transition.
 */
router.put('/restaurant/status', authenticatePOS, async (req, res) => {
  try {
    const isOnline = req.body.is_online ? 1 : 0;
    const restRow = await mGet(`SELECT id, is_online FROM restaurants WHERE db_file_path = ?`, [req.dbFile]);
    if (!restRow) return res.status(404).json({ error: 'Restaurant not found' });

    const wasOnline = !!restRow.is_online;
    const goingOnline = isOnline === 1;
    const db = getRestaurantDb(req.dbFile);

    if (goingOnline && !wasOnline) {
      // OFFLINE -> ONLINE: transactional reset of all items + status log
      const results = await rTransaction(db, [
        { sql: `UPDATE menu SET status = 'AVAILABLE'`, params: [] },
      ]);
      const itemsReset = results[0]?.changes || 0;

      await mRun(`UPDATE restaurants SET is_online = 1, status = 'ONLINE' WHERE id = ?`, [restRow.id]);
      await mRun(
        `INSERT INTO status_logs (restaurant_id, old_status, new_status, items_reset, changed_by) VALUES (?, 'OFFLINE', 'ONLINE', ?, ?)`,
        [restRow.id, itemsReset, req.user?.name || 'pos']
      );

      return res.json({ success: true, is_online: 1, items_reset: itemsReset });
    }

    if (isOnline === 0 && wasOnline) {
      await mRun(`UPDATE restaurants SET is_online = 0, status = 'OFFLINE' WHERE id = ?`, [restRow.id]);
      await mRun(
        `INSERT INTO status_logs (restaurant_id, old_status, new_status, items_reset, changed_by) VALUES (?, 'ONLINE', 'OFFLINE', 0, ?)`,
        [restRow.id, req.user?.name || 'pos']
      );
      return res.json({ success: true, is_online: 0, items_reset: 0 });
    }

    // No state change — idempotent
    return res.json({ success: true, is_online: wasOnline ? 1 : 0, items_reset: 0, unchanged: true });
  } catch (err) {
    console.error('restaurant status error:', err);
    res.status(500).json({ error: err.message });
  }
});

/** GET /pos/api/restaurant/status — current status + recent transitions. */
router.get('/restaurant/status', authenticatePOS, async (req, res) => {
  try {
    const restRow = await mGet(
      `SELECT id, restaurant_name, is_online, logo_url FROM restaurants WHERE db_file_path = ?`,
      [req.dbFile]
    );
    if (!restRow) return res.status(404).json({ error: 'Restaurant not found' });

    const logs = await mAll(
      `SELECT * FROM status_logs WHERE restaurant_id = ? ORDER BY created_at DESC LIMIT 10`,
      [restRow.id]
    );

    res.json({
      success: true,
      restaurant: {
        id: restRow.id,
        name: restRow.restaurant_name,
        is_online: !!restRow.is_online,
        logo_url: restRow.logo_url,
      },
      recent_logs: logs,
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

module.exports = router;
