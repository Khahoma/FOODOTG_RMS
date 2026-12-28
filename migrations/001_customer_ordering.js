/**
 * Migration 001: Customer Ordering System
 * Adds tables for customers, OTP verification, AD banners,
 * WhatsApp automation, and status logging.
 *
 * Idempotent — safe to run multiple times.
 */

const sqlite3 = require('sqlite3').verbose();
const path = require('path');

const dbPath = process.env.MASTER_DB_PATH || path.join(__dirname, '..', 'master.db');
const db = new sqlite3.Database(dbPath);

function run(sql, params = []) {
  return new Promise((resolve, reject) => {
    db.run(sql, params, (err) => (err ? reject(err) : resolve()));
  });
}

function all(sql, params = []) {
  return new Promise((resolve, reject) => {
    db.all(sql, params, (err, rows) => (err ? reject(err) : resolve(rows)));
  });
}

async function safeAddColumn(table, column, ddl) {
  // Check if column exists before ALTER TABLE (SQLite has no IF NOT EXISTS for columns)
  const cols = await all(`PRAGMA table_info(${table})`);
  if (!cols.find((c) => c.name === column)) {
    await run(`ALTER TABLE ${table} ADD COLUMN ${ddl}`);
    console.log(`  ✓ ${table}.${column} added`);
  } else {
    console.log(`  - ${table}.${column} already exists`);
  }
}

async function migrate() {
  console.log(`Running migration 001 on: ${dbPath}\n`);

  // ---------- CUSTOMERS ----------
  await run(`CREATE TABLE IF NOT EXISTS customers (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    phone TEXT UNIQUE NOT NULL,
    email TEXT UNIQUE NOT NULL,
    password_hash TEXT,
    profile_picture TEXT,
    address TEXT,
    pincode TEXT,
    lat REAL,
    lng REAL,
    whatsapp_opt_in INTEGER DEFAULT 0,
    is_active INTEGER DEFAULT 1,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
  )`);
  console.log('  ✓ customers table ready');

  // ---------- OTP VERIFICATIONS ----------
  await run(`CREATE TABLE IF NOT EXISTS otp_verifications (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    identifier TEXT NOT NULL,          -- phone or email value being verified
    channel TEXT NOT NULL,             -- 'phone' | 'email'
    purpose TEXT NOT NULL,             -- 'signup' | 'login' | 'update_phone' | 'update_email'
    otp_code TEXT NOT NULL,
    customer_id INTEGER,
    is_verified INTEGER DEFAULT 0,
    attempts INTEGER DEFAULT 0,
    expires_at DATETIME NOT NULL,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
  )`);
  console.log('  ✓ otp_verifications table ready');

  // ---------- AD BANNERS ----------
  await run(`CREATE TABLE IF NOT EXISTS ad_banners (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    image_url TEXT NOT NULL,
    title TEXT,
    alt_text TEXT,
    link_url TEXT,
    sort_order INTEGER DEFAULT 0,
    is_active INTEGER DEFAULT 1,
    start_at DATETIME,
    end_at DATETIME,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
  )`);
  console.log('  ✓ ad_banners table ready');

  // ---------- WHATSAPP TEMPLATES ----------
  await run(`CREATE TABLE IF NOT EXISTS whatsapp_templates (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT UNIQUE NOT NULL,
    body TEXT NOT NULL,
    trigger_time TEXT,                 -- e.g. '11:30' or '18:30' (Asia/Kolkata)
    is_active INTEGER DEFAULT 1,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
  )`);
  console.log('  ✓ whatsapp_templates table ready');

  // ---------- WHATSAPP LOGS ----------
  await run(`CREATE TABLE IF NOT EXISTS whatsapp_logs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    customer_id INTEGER,
    template_id INTEGER,
    payload TEXT,
    status TEXT DEFAULT 'pending',     -- 'sent' | 'failed' | 'dry_run' | 'pending'
    error_message TEXT,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (customer_id) REFERENCES customers(id),
    FOREIGN KEY (template_id) REFERENCES whatsapp_templates(id)
  )`);
  console.log('  ✓ whatsapp_logs table ready');

  // ---------- STATUS LOGS ----------
  await run(`CREATE TABLE IF NOT EXISTS status_logs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    restaurant_id INTEGER NOT NULL,
    old_status TEXT,
    new_status TEXT NOT NULL,          -- 'ONLINE' | 'OFFLINE'
    items_reset INTEGER DEFAULT 0,     -- how many menu items reset to AVAILABLE
    changed_by TEXT,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
  )`);
  console.log('  ✓ status_logs table ready');

  // ---------- RESTAURANT COLUMNS ----------
  console.log('\nAdding missing columns to restaurants:');
  await safeAddColumn('restaurants', 'lat', 'lat REAL');
  await safeAddColumn('restaurants', 'lng', 'lng REAL');
  await safeAddColumn('restaurants', 'address', 'address TEXT');
  await safeAddColumn('restaurants', 'status', `status TEXT DEFAULT 'ONLINE'`);
  // is_online (INTEGER 0/1) already exists in original schema; keep in sync with status

  // ---------- MENU COLUMNS ----------
  console.log('\nAdding missing columns to menu:');
  await safeAddColumn('menu', 'status', `status TEXT DEFAULT 'AVAILABLE'`);

  console.log('\n✅ Migration 001 complete.');
  db.close();
}

migrate().catch((err) => {
  console.error('❌ Migration failed:', err.message);
  db.close();
  process.exit(1);
});
