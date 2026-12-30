/**
 * Database connection management.
 * master.db holds restaurants + platform tables.
 * Each restaurant gets its own SQLite file for menu/orders/transactions.
 */

const sqlite3 = require('sqlite3').verbose();
const path = require('path');

const masterDbPath = process.env.MASTER_DB_PATH || path.join(__dirname, '..', 'master.db');
const masterDb = new sqlite3.Database(masterDbPath);

const activeDatabases = {};

function getRestaurantDb(dbFileName) {
  if (!dbFileName) throw new Error('dbFileName is required');
  if (!activeDatabases[dbFileName]) {
    const dbPath = path.join(__dirname, '..', dbFileName);
    const db = new sqlite3.Database(dbPath);

    db.serialize(() => {
      db.run(`CREATE TABLE IF NOT EXISTS menu (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT NOT NULL,
        category TEXT NOT NULL,
        price REAL NOT NULL,
        tax_rate REAL DEFAULT 5.0,
        diet_type TEXT DEFAULT 'Veg',
        image_url TEXT,
        status TEXT DEFAULT 'AVAILABLE'
      )`);
      // Ensure status column exists (for existing databases migrated from older versions)
      db.run(`ALTER TABLE menu ADD COLUMN status TEXT DEFAULT 'AVAILABLE'`, () => {});
      db.run(`CREATE TABLE IF NOT EXISTS pos_users (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT NOT NULL,
        phone TEXT UNIQUE NOT NULL,
        email TEXT UNIQUE NOT NULL,
        status TEXT DEFAULT 'pending',
        role TEXT DEFAULT 'operator'
      )`);
      db.run(`ALTER TABLE pos_users ADD COLUMN role TEXT DEFAULT 'operator'`, () => {});
      db.run(`CREATE TABLE IF NOT EXISTS orders (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        customer_name TEXT,
        customer_phone TEXT,
        customer_email TEXT,
        total REAL NOT NULL,
        payment_method TEXT NOT NULL,
        billed_by TEXT,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP
      )`);
      db.run(`ALTER TABLE orders ADD COLUMN customer_email TEXT`, () => {});
      db.run(`ALTER TABLE orders ADD COLUMN billed_by TEXT`, () => {});
      db.run(`CREATE TABLE IF NOT EXISTS transactions (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        order_id INTEGER,
        item_id INTEGER,
        quantity INTEGER,
        price REAL,
        FOREIGN KEY (order_id) REFERENCES orders(id),
        FOREIGN KEY (item_id) REFERENCES menu(id)
      )`);
    });

    activeDatabases[dbFileName] = db;
  }
  return activeDatabases[dbFileName];
}

/** Promisified helpers for masterDb. */
function mGet(sql, params = []) {
  return new Promise((resolve, reject) => {
    masterDb.get(sql, params, (err, row) => (err ? reject(err) : resolve(row)));
  });
}

function mAll(sql, params = []) {
  return new Promise((resolve, reject) => {
    masterDb.all(sql, params, (err, rows) => (err ? reject(err) : resolve(rows)));
  });
}

function mRun(sql, params = []) {
  return new Promise((resolve, reject) => {
    masterDb.run(sql, params, function (err) {
      if (err) reject(err);
      else resolve({ lastID: this.lastID, changes: this.changes });
    });
  });
}

/** Promisified helpers for per-restaurant DBs. */
function rGet(db, sql, params = []) {
  return new Promise((resolve, reject) => {
    db.get(sql, params, (err, row) => (err ? reject(err) : resolve(row)));
  });
}

function rAll(db, sql, params = []) {
  return new Promise((resolve, reject) => {
    db.all(sql, params, (err, rows) => (err ? reject(err) : resolve(rows)));
  });
}

function rRun(db, sql, params = []) {
  return new Promise((resolve, reject) => {
    db.run(sql, params, function (err) {
      if (err) reject(err);
      else resolve({ lastID: this.lastID, changes: this.changes });
    });
  });
}

/**
 * Execute a series of operations inside a SQLite transaction.
 * The db is the target restaurant database handle.
 * operations: array of { sql, params } to run sequentially.
 * Rolls back on any error; commits on success.
 */
function rTransaction(db, operations) {
  return new Promise((resolve, reject) => {
    db.serialize(() => {
      db.run('BEGIN TRANSACTION');
      let hadError = null;
      const results = [];

      const runNext = (i) => {
        if (hadError) return;
        if (i >= operations.length) {
          db.run('COMMIT', (err) => {
            if (err) {
              db.run('ROLLBACK');
              reject(err);
            } else {
              resolve(results);
            }
          });
          return;
        }
        const { sql, params } = operations[i];
        db.run(sql, params, function (err) {
          if (err) {
            hadError = err;
            db.run('ROLLBACK', () => reject(err));
          } else {
            results.push({ lastID: this.lastID, changes: this.changes });
            runNext(i + 1);
          }
        });
      };

      runNext(0);
    });
  });
}

module.exports = {
  masterDb,
  masterDbPath,
  getRestaurantDb,
  mGet,
  mAll,
  mRun,
  rGet,
  rAll,
  rRun,
  rTransaction,
};
