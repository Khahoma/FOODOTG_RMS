const express = require('express');
const sqlite3 = require('sqlite3').verbose();
const path = require('path');
const bcrypt = require('bcrypt');
const jwt = require('jsonwebtoken');
const { exec } = require('child_process');
const multer = require('multer');
const fs = require('fs');

const app = express();
const port = process.env.PORT || 3001;
const JWT_SECRET = process.env.JWT_SECRET || 'your_super_secret_key_change_this';

app.use(express.json());

// Serve uploaded files (banners, profile pics, menu photos) at /uploads/*
app.use('/uploads', express.static(path.join(__dirname, 'public', 'uploads')));

// POS operator UI at /pos
app.use('/pos', express.static(path.join(__dirname, 'pos_public')));

// Admin static files - no server-side auth required
// Protection is via client-side modal login that checks localStorage
// API endpoints (/admin/api/*) are protected by authenticateAdmin middleware
app.use('/admin', express.static(path.join(__dirname, 'admin_public')));

// Customer storefront is the domain root (foodotg.com/).
// Registered BEFORE the public_main static so it wins the '/' route.
app.get('/', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});
// Legacy customer URL kept working as a redirect to the root
app.get('/customer', (req, res) => {
  res.redirect('/');
});

const publicMainDir = path.join(__dirname, 'public_main');
if (fs.existsSync(publicMainDir)) {
  app.use(express.static(publicMainDir));
}

const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    const uploadDir = path.join(__dirname, 'public', 'uploads');
    if (!fs.existsSync(uploadDir)) fs.mkdirSync(uploadDir, { recursive: true });
    cb(null, uploadDir);
  },
  filename: (req, file, cb) => {
    cb(null, Date.now() + path.extname(file.originalname));
  }
});
const upload = multer({ storage: storage });

const masterDbPath = path.join(__dirname, 'master.db');
const masterDb = new sqlite3.Database(masterDbPath);

// ---------------------------------------------------------------------------
// Shared DB helpers (promisified)
// ---------------------------------------------------------------------------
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

// Shared per-restaurant DB cache + schema bootstrap

const activeDatabases = {};
function getRestaurantDb(dbFileName) {
  if (!dbFileName) throw new Error('dbFileName is required');
  if (!activeDatabases[dbFileName]) {
    const dbPath = path.join(__dirname, dbFileName);
    const db = new sqlite3.Database(dbPath);

    // Helper to run ALTER TABLE and ignore "duplicate column" errors
    function addColumnIfNotExists(table, column, ddl) {
      db.run(`ALTER TABLE ${table} ADD COLUMN ${ddl}`, (err) => {
        if (err && !err.message.includes('duplicate column')) {
          console.error(`Error adding column ${column} to ${table}:`, err.message);
        }
      });
    }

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
        order_type TEXT DEFAULT 'dine_in',
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP
      )`);
      db.run(`ALTER TABLE orders ADD COLUMN customer_email TEXT`, () => {});
      db.run(`ALTER TABLE orders ADD COLUMN billed_by TEXT`, () => {});
      db.run(`ALTER TABLE orders ADD COLUMN order_type TEXT DEFAULT 'dine_in'`, () => {});
      db.run(`CREATE TABLE IF NOT EXISTS transactions (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        order_id INTEGER,
        item_id INTEGER,
        quantity INTEGER,
        price REAL,
        FOREIGN KEY (order_id) REFERENCES orders(id),
        FOREIGN KEY (item_id) REFERENCES menu(id)
      )`);

      // Run migrations for this restaurant database (idempotent column additions)
      // These ALTER TABLE statements will fail silently if columns already exist
      addColumnIfNotExists('orders', 'order_type', "order_type TEXT DEFAULT 'dine_in'");
      addColumnIfNotExists('orders', 'customer_name', 'customer_name TEXT');
      addColumnIfNotExists('orders', 'payment_method', 'payment_method TEXT');
      addColumnIfNotExists('orders', 'billed_by', 'billed_by TEXT');
      db.run(`CREATE INDEX IF NOT EXISTS idx_orders_type_created ON orders(order_type, created_at DESC)`);
    });

    activeDatabases[dbFileName] = db;
  }
  return activeDatabases[dbFileName];
}

// ---------------------------------------------------------------------------
// Bootstrap: base tables + seed
// ---------------------------------------------------------------------------
masterDb.serialize(() => {
  masterDb.run(
    `CREATE TABLE IF NOT EXISTS restaurants (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      restaurant_name TEXT NOT NULL,
      username TEXT UNIQUE NOT NULL,
      password_hash TEXT NOT NULL,
      db_file_path TEXT NOT NULL,
      logo_url TEXT,
      is_online INTEGER DEFAULT 1
    )`,
    () => {
      masterDb.get('SELECT COUNT(*) as count FROM restaurants', async (err, row) => {
        if (!err && row && row.count === 0) {
          const hashedPassword = await bcrypt.hash('FoodOTG#0506', 10);
          masterDb.run(
            'INSERT INTO restaurants (restaurant_name, username, password_hash, db_file_path, logo_url, is_online) VALUES (?, ?, ?, ?, ?, ?)',
            ['Cafe FoodOTG', 'FooDOTG', hashedPassword, 'FoodOTG.db', 'Logo_Green_BG_3.png', 1]
          );
        }
      });
    }
  );

  masterDb.run(
    `CREATE TABLE IF NOT EXISTS admin_users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      username TEXT UNIQUE NOT NULL,
      password_hash TEXT NOT NULL
    )`,
    () => {
      masterDb.get('SELECT COUNT(*) as count FROM admin_users', async (err, row) => {
        if (!err && row && row.count === 0) {
          const hashedAdminPass = await bcrypt.hash('Admin#0506', 10);
          masterDb.run(
            'INSERT INTO admin_users (username, password_hash) VALUES (?, ?)',
            ['admin', hashedAdminPass]
          );
        }
      });
    }
  );

  // New platform tables (idempotent)
  masterDb.run(`CREATE TABLE IF NOT EXISTS customers (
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
  masterDb.run(`CREATE TABLE IF NOT EXISTS otp_verifications (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    identifier TEXT NOT NULL,
    channel TEXT NOT NULL,
    purpose TEXT NOT NULL,
    otp_code TEXT NOT NULL,
    customer_id INTEGER,
    is_verified INTEGER DEFAULT 0,
    attempts INTEGER DEFAULT 0,
    expires_at DATETIME NOT NULL,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
  )`);
  masterDb.run(`CREATE TABLE IF NOT EXISTS ad_banners (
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
  masterDb.run(`CREATE TABLE IF NOT EXISTS whatsapp_templates (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT UNIQUE NOT NULL,
    body TEXT NOT NULL,
    trigger_time TEXT,
    is_active INTEGER DEFAULT 1,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
  )`);
  masterDb.run(`CREATE TABLE IF NOT EXISTS whatsapp_logs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    customer_id INTEGER,
    template_id INTEGER,
    payload TEXT,
    status TEXT DEFAULT 'pending',
    error_message TEXT,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (customer_id) REFERENCES customers(id),
    FOREIGN KEY (template_id) REFERENCES whatsapp_templates(id)
  )`);
  masterDb.run(`CREATE TABLE IF NOT EXISTS status_logs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    restaurant_id INTEGER NOT NULL,
    old_status TEXT,
    new_status TEXT NOT NULL,
    items_reset INTEGER DEFAULT 0,
    changed_by TEXT,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
  )`);
  masterDb.run(`CREATE TABLE IF NOT EXISTS customer_orders (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    customer_id INTEGER NOT NULL,
    total REAL NOT NULL,
    restaurant_id INTEGER,
    status TEXT DEFAULT 'pending',
    payment_method TEXT,
    items TEXT,
    delivery_address TEXT,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
  )`);

  // Helper to run ALTER TABLE and ignore "duplicate column" errors
  function addColumnMaster(table, column, ddl) {
    masterDb.run(`ALTER TABLE ${table} ADD COLUMN ${ddl}`, (err) => {
      if (err && !err.message.includes('duplicate column')) {
        console.error(`Error adding column ${column} to ${table}:`, err.message);
      }
    });
  }

  // Add missing columns to customer_orders (idempotent)
  addColumnMaster('customer_orders', 'order_type', "order_type TEXT DEFAULT 'online'");
  addColumnMaster('customer_orders', 'payment_method', 'payment_method TEXT');
  addColumnMaster('customer_orders', 'billed_by', 'billed_by TEXT');
  masterDb.run(`CREATE INDEX IF NOT EXISTS idx_customer_orders_type_created ON customer_orders(order_type, created_at DESC)`);

  // Missing columns on restaurants (safe ALTERs)
  ['lat REAL', 'lng REAL', 'address TEXT', "status TEXT DEFAULT 'ONLINE'", 'assigned_id TEXT'].forEach((ddl) => {
    const colName = ddl.split(' ')[0];
    masterDb.run(`ALTER TABLE restaurants ADD COLUMN ${ddl}`, (err) => {
      if (err && !err.message.includes('duplicate column')) {
        console.error(`Error adding column ${colName} to restaurants:`, err.message);
      }
    });
  });
});

// ---------------------------------------------------------------------------
// Middleware: token guards
// ---------------------------------------------------------------------------
function authenticateAdmin(req, res, next) {
  const authHeader = req.headers['authorization'];
  if (!authHeader) {
    return res.status(401).json({ error: 'Admin authentication required. Please login to continue.' });
  }
  const token = authHeader.split(' ')[1];
  jwt.verify(token, JWT_SECRET, (err, decoded) => {
    if (err) return res.status(403).json({ error: 'Invalid or expired admin token' });
    if (decoded.role !== 'superadmin') {
      return res.status(403).json({ error: 'Admin access required' });
    }
    req.adminUser = decoded;
    next();
  });
}

function authenticateAndRouteDb(req, res, next) {
  const authHeader = req.headers['authorization'];
  if (!authHeader) {
    return res.status(401).json({ error: 'Authentication required. Please login to continue.' });
  }
  const token = authHeader.split(' ')[1];
  jwt.verify(token, JWT_SECRET, (err, decoded) => {
    if (err) return res.status(403).json({ error: 'Failed to authenticate token' });
    req.restaurantName = decoded.restaurantName;
    req.dbFileName = decoded.dbFile;
    req.db = getRestaurantDb(decoded.dbFile);
    req.user = {
      role: decoded.role || 'operator',
      operatorName: decoded.operatorName || null
    };
    next();
  });
}

function authenticateCustomer(req, res, next) {
  const authHeader = req.headers['authorization'];
  if (!authHeader) return res.status(401).json({ error: 'Authorization header required' });
  const token = authHeader.split(' ')[1];
  if (!token) return res.status(401).json({ error: 'Token required' });
  try {
    const decoded = jwt.verify(token, JWT_SECRET);
    if (decoded.role !== 'customer') {
      return res.status(403).json({ error: 'Invalid role for customer access' });
    }
    req.customer = decoded;
    req.customerId = decoded.customerId;
    next();
  } catch (err) {
    res.status(401).json({ error: 'Invalid or expired token' });
  }
}

// ===========================================================================
// MODULAR ROUTES
// ===========================================================================

// Customer auth/profile/orders (mounted at /api/customer)
const customerModule = require('./controllers/customerController');
app.use('/api/customer', customerModule.router);
// Public storefront endpoints (/api/storefront/*)
app.use('/api', customerModule.storefrontRouter);

// AD banners, WhatsApp templates/logs, status logs — adminController exposes
// POST /admin/api/login (public) before its authenticateAdmin gate.
app.use('/admin/api', require('./controllers/adminController'));

// ===========================================================================
// LEGACY ROUTES (preserved — POS UI + admin panel depend on these)
// ===========================================================================

// --- POS auth ---
app.post('/pos/api/login', (req, res) => {
  const { username, password } = req.body;
  masterDb.get('SELECT * FROM restaurants WHERE username = ?', [username], async (err, restaurant) => {
    if (err || !restaurant) return res.status(401).json({ error: 'Invalid username or password' });

    const passwordMatch = await bcrypt.compare(password, restaurant.password_hash);
    if (!passwordMatch) return res.status(401).json({ error: 'Invalid username or password' });

    const token = jwt.sign(
      { id: restaurant.id, restaurantName: restaurant.restaurant_name, dbFile: restaurant.db_file_path },
      JWT_SECRET,
      { expiresIn: '24h' }
    );
    res.json({ success: true, token, restaurantName: restaurant.restaurant_name, logo_url: restaurant.logo_url || '' });
  });
});

app.post('/pos/api/upload', authenticateAndRouteDb, upload.single('image'), (req, res) => {
  if (!req.file) return res.status(400).json({ success: false, error: 'No file uploaded' });
  res.json({ success: true, imageUrl: `/uploads/${req.file.filename}` });
});

app.post('/pos/api/upload-menu', authenticateAndRouteDb, upload.single('menuFile'), (req, res) => {
  if (!req.file) return res.status(400).json({ success: false, error: 'No file uploaded' });

  const filePath = req.file.path;
  const fileExt = filePath.substring(filePath.lastIndexOf('.')).toLowerCase();

  let records = [];

  if (fileExt === '.csv') {
    const content = fs.readFileSync(filePath, 'utf-8');
    const lines = content.split('\n').filter(line => line.trim());
    if (lines.length > 0) {
      const headers = lines[0].split(',').map(h => h.trim());
      for (let i = 1; i < lines.length; i++) {
        const values = lines[i].split(',').map(v => v.trim());
        const record = {};
        headers.forEach((header, index) => {
          record[header] = values[index] || '';
        });
        records.push(record);
      }
    }
  } else {
    fs.unlinkSync(filePath);
    return res.status(501).json({
      success: false,
      error: 'Excel file parsing not yet configured. Please use CSV format for now.'
    });
  }

  const rdb = req.db;
  if (records.length === 0) {
    fs.unlinkSync(filePath);
    return res.json({ success: true, message: 'No records found in file' });
  }

  let successCount = 0;
  let errorCount = 0;

  records.forEach(record => {
    const name = record.name || '';
    const category = record.category || 'Mains';
    const dietType = record.diet_type || 'Veg';
    const price = parseFloat(record.price) || 0;
    const taxRate = parseFloat(record.tax_rate) || 5;
    const imageUrl = record.image_url || '';

    if (!name) {
      errorCount++;
      return;
    }

    const stmt = rdb.prepare(
      'INSERT INTO menu (name, category, price, tax_rate, diet_type, image_url, status) VALUES (?, ?, ?, ?, ?, ?, ?)'
    );
    stmt.run([name, category, price, taxRate, dietType, imageUrl, 'AVAILABLE'], function (err) {
      if (err) errorCount++;
      else successCount++;
    });
    stmt.finalize();
  });

  setTimeout(() => {
    fs.unlinkSync(filePath);
    res.json({
      success: true,
      message: `Upload complete: ${successCount} items added, ${errorCount} errors`
    });
  }, 500);
});

app.get('/pos/api/menu', authenticateAndRouteDb, (req, res) => {
  req.db.all('SELECT * FROM menu', [], (err, rows) => {
    if (err) return res.status(500).json({ error: err.message });
    masterDb.get('SELECT logo_url, is_online, restaurant_name, assigned_id, address FROM restaurants WHERE db_file_path = ?', [req.dbFileName], (err2, restaurantRow) => {
      if (err2 || !restaurantRow) {
        res.json({ restaurant: req.restaurantName, menu: rows, logo_url: '', is_online: true });
        return;
      }
      res.json({
        restaurant: restaurantRow.restaurant_name || req.restaurantName,
        menu: rows,
        logo_url: restaurantRow.logo_url || '',
        is_online: restaurantRow.is_online !== undefined ? restaurantRow.is_online : 1,
        assigned_id: restaurantRow.assigned_id || null,
        address: restaurantRow.address || null
      });
    });
  });
});

app.post('/pos/api/menu', authenticateAndRouteDb, (req, res) => {
  const { name, category, price, tax_rate, diet_type, image_url } = req.body;
  const stmt = req.db.prepare(
    'INSERT INTO menu (name, category, price, tax_rate, diet_type, image_url) VALUES (?, ?, ?, ?, ?, ?)'
  );
  stmt.run(
    [name, category, parseFloat(price), parseFloat(tax_rate), diet_type || 'Veg', image_url || 'Logo_Green_BG_3.png'],
    function (err) {
      if (err) return res.status(500).json({ error: err.message });
      res.json({ success: true, id: this.lastID });
    }
  );
  stmt.finalize();
});

app.put('/pos/api/menu/:id', authenticateAndRouteDb, (req, res) => {
  const { name, category, price, tax_rate, diet_type, image_url } = req.body;
  const stmt = req.db.prepare(
    'UPDATE menu SET name = ?, category = ?, price = ?, tax_rate = ?, diet_type = ?, image_url = ? WHERE id = ?'
  );
  stmt.run(
    [name, category, parseFloat(price), parseFloat(tax_rate), diet_type || 'Veg', image_url, req.params.id],
    function (err) {
      if (err) return res.status(500).json({ error: err.message });
      res.json({ success: true });
    }
  );
  stmt.finalize();
});

app.delete('/pos/api/menu/:id', authenticateAndRouteDb, (req, res) => {
  req.db.run('DELETE FROM menu WHERE id = ?', [req.params.id], function (err) {
    if (err) return res.status(500).json({ error: err.message });
    res.json({ success: true });
  });
});

app.get('/api/restaurants', (req, res) => {
  masterDb.all('SELECT id, restaurant_name, assigned_id, is_online FROM restaurants', [], (err, rows) => {
    if (err) return res.status(500).json({ error: err.message });
    res.json({ success: true, restaurants: rows });
  });
});

app.get('/pos/api/restaurants', (req, res) => {
  masterDb.all('SELECT id, restaurant_name, assigned_id, is_online FROM restaurants', [], (err, rows) => {
    if (err) return res.status(500).json({ error: err.message });
    res.json({ success: true, restaurants: rows });
  });
});

// AD Banners for customer page (public read)
app.get('/api/ad-banners', (req, res) => {
  masterDb.all('SELECT * FROM ad_banners WHERE is_active = 1 ORDER BY sort_order', [], (err, rows) => {
    if (err) return res.status(500).json({ error: err.message });
    res.json(rows || []);
  });
});

app.post('/pos/api/register-operator', (req, res) => {
  const { restaurantId, name, phone, email } = req.body;
  if (!restaurantId || !name || !phone || !email) {
    return res.status(400).json({ error: 'All fields are required' });
  }

  masterDb.get('SELECT db_file_path FROM restaurants WHERE id = ?', [restaurantId], (err, row) => {
    if (!row) return res.status(404).json({ error: 'Restaurant not found' });
    const rdb = getRestaurantDb(row.db_file_path);
    const stmt = rdb.prepare(
      'INSERT INTO pos_users (name, phone, email, status) VALUES (?, ?, ?, "pending")'
    );
    stmt.run([name, phone, email], function (err) {
      if (err) return res.status(400).json({ error: 'Phone or Email already registered' });
      res.json({ success: true, message: 'Registration submitted. Awaiting Admin Email OTP authorization.' });
    });
    stmt.finalize();
  });
});

app.post('/pos/api/operator-login', (req, res) => {
  const { restaurantId, email, phone } = req.body;
  masterDb.get('SELECT db_file_path, restaurant_name FROM restaurants WHERE id = ?', [restaurantId], (err, row) => {
    if (!row) return res.status(404).json({ error: 'Restaurant not found' });
    const rdb = getRestaurantDb(row.db_file_path);
    rdb.get('SELECT * FROM pos_users WHERE email = ? AND phone = ?', [email, phone], (err, user) => {
      if (err || !user) return res.status(401).json({ error: 'Operator not found' });
      if (user.status !== 'approved') return res.status(403).json({ error: 'Account pending admin authorization / OTP approval.' });
      const token = jwt.sign(
        { id: restaurantId, restaurantName: row.restaurant_name, dbFile: row.db_file_path, role: user.role || 'operator', operatorName: user.name },
        JWT_SECRET,
        { expiresIn: '24h' }
      );
      res.json({ success: true, user: { id: user.id, name: user.name, email: user.email, role: user.role || 'operator' }, token });
    });
  });
});

app.post('/pos/api/orders', authenticateAndRouteDb, (req, res) => {
  const { customerName, customerPhone, customerEmail, billedBy, total, paymentMethod, orderType } = req.body;

  // Validate order data
  const validation = validateOrderData({ paymentMethod, orderType, billedBy });
  if (!validation.valid) return res.status(400).json({ error: validation.message });

  // Use operator name from token (set during login), fallback to billedBy from client, then 'Admin'
  const operatorName = req.user.operatorName || billedBy || 'Admin';

  const stmt = req.db.prepare(
    'INSERT INTO orders (customer_name, customer_phone, customer_email, total, payment_method, billed_by, order_type) VALUES (?, ?, ?, ?, ?, ?, ?)'
  );
  stmt.run([customerName || '', customerPhone || '', customerEmail || '', total, paymentMethod || 'cash', operatorName, orderType || 'dine_in'], function (err) {
    if (err) return res.status(500).json({ error: err.message });
    res.json({ success: true, orderId: this.lastID });
  });
  stmt.finalize();
});

app.post('/pos/api/transactions', authenticateAndRouteDb, (req, res) => {
  const { orderId, itemId, quantity, price } = req.body;
  const stmt = req.db.prepare(
    'INSERT INTO transactions (order_id, item_id, quantity, price) VALUES (?, ?, ?, ?)'
  );
  stmt.run([orderId, itemId, quantity, price], function (err) {
    if (err) return res.status(500).json({ error: err.message });
    res.json({ success: true });
  });
  stmt.finalize();
});

app.get('/pos/api/analytics', authenticateAndRouteDb, (req, res) => {
  req.db.all('SELECT * FROM orders ORDER BY created_at DESC', [], (err, orders) => {
    if (err) return res.status(500).json({ error: err.message });
    req.db.all(
      `SELECT t.order_id as orderId, o.payment_method as paymentMethod, o.total as orderTotal, o.created_at as createdAt, m.name as itemName, t.quantity, t.price
       FROM transactions t JOIN orders o ON t.order_id = o.id JOIN menu m ON t.item_id = m.id ORDER BY o.created_at DESC`,
      [],
      (err, transactions) => {
        // Calculate KPIs
        const totalRevenue = orders.reduce((sum, o) => sum + (o.total || 0), 0);
        const totalOrders = orders.length;
        const avgOrderValue = totalOrders > 0 ? totalRevenue / totalOrders : 0;

        res.json({ success: true, orders, transactions, total_revenue: totalRevenue, total_orders: totalOrders, avg_order_value: avgOrderValue });
      }
    );
  });
});

// Get restaurant info and logo for POS UI
app.get('/pos/api/restaurant/info', authenticateAndRouteDb, (req, res) => {
  masterDb.get('SELECT restaurant_name, logo_url FROM restaurants WHERE db_file_path = ?', [req.dbFileName], (err, row) => {
    if (err || !row) {
      const restaurantName = req.restaurantName || 'FoodOTG';
      res.json({ success: true, restaurant_name: restaurantName, logo_url: '' });
      return;
    }
    res.json({ success: true, restaurant_name: row.restaurant_name, logo_url: row.logo_url || '' });
  });
});

// Update restaurant logo (authenticated operators can update their own restaurant's logo)
app.post('/pos/api/restaurant/logo', authenticateAndRouteDb, (req, res) => {
  const { logo_url } = req.body;
  masterDb.get('SELECT id FROM restaurants WHERE db_file_path = ?', [req.dbFileName], (err, row) => {
    if (!row || err) {
      console.error('Failed to read restaurant info for logo update:', err);
      return res.status(404).json({ error: 'Restaurant not found' });
    }
    masterDb.run('UPDATE restaurants SET logo_url = ? WHERE id = ?', [logo_url, row.id], function (updateErr) {
      if (updateErr) {
        console.error('Failed to update logo in DB:', updateErr);
        return res.status(500).json({ error: 'Database error updating logo' });
      }
      res.json({ success: true });
    });
  });
});

// Logout endpoint for POS operators
app.post('/pos/api/logout', (req, res) => {
  res.json({ success: true, message: 'Logged out successfully' });
});

// --- POS Operator: Get Restaurant Details (for Edit) ---
app.get('/pos/api/restaurant/details', authenticateAndRouteDb, (req, res) => {
  masterDb.get(
    'SELECT id, restaurant_name, username, lat, lng, address, assigned_id, logo_url FROM restaurants WHERE db_file_path = ?',
    [req.dbFileName],
    (err, row) => {
      if (err || !row) {
        return res.status(404).json({ error: 'Restaurant not found' });
      }
      res.json({
        success: true,
        id: row.id,
        restaurant_name: row.restaurant_name,
        username: row.username,
        lat: row.lat,
        lng: row.lng,
        address: row.address,
        assigned_id: row.assigned_id,
        logo_url: row.logo_url || ''
      });
    }
  );
});

// --- POS Operator: Update Restaurant Details (POS Login + Location) ---
app.put('/pos/api/restaurant/details', authenticateAndRouteDb, async (req, res) => {
  const { restaurant_name, username, password, lat, lng, address, assigned_id } = req.body;

  // Validate required fields
  if (!restaurant_name || !username) {
    return res.status(400).json({ error: 'Restaurant name and username are required' });
  }

  try {
    // Check if username already exists for another restaurant
    const existing = await mGet('SELECT id FROM restaurants WHERE username = ? AND db_file_path != ?', [username, req.dbFileName]);
    if (existing) {
      return res.status(400).json({ error: 'Username already exists for another restaurant' });
    }

    const updates = [];
    const params = [];

    updates.push('restaurant_name = ?');
    params.push(restaurant_name);

    updates.push('username = ?');
    params.push(username);

    // Only update lat/lng/address if provided
    if (lat !== undefined) {
      updates.push('lat = ?');
      params.push(lat);
    }
    if (lng !== undefined) {
      updates.push('lng = ?');
      params.push(lng);
    }
    if (address !== undefined) {
      updates.push('address = ?');
      params.push(address);
    }
    if (assigned_id !== undefined) {
      updates.push('assigned_id = ?');
      params.push(assigned_id);
    }

    // Handle password update if provided
    if (password && password.trim()) {
      const password_hash = await bcrypt.hash(password, 10);
      updates.push('password_hash = ?');
      params.push(password_hash);
    }

    params.push(req.dbFileName); // for WHERE clause

    masterDb.run(
      `UPDATE restaurants SET ${updates.join(', ')} WHERE db_file_path = ?`,
      params,
      function (err) {
        if (err) return res.status(500).json({ error: err.message });
        if (this.changes === 0) return res.status(404).json({ error: 'Restaurant not found' });
        res.json({ success: true, message: 'Restaurant details updated successfully' });
      }
    );
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

// --- POS Operator: Update Restaurant Status (Online/Offline) ---
app.put('/pos/api/restaurant/status', authenticateAndRouteDb, (req, res) => {
  const { is_online } = req.body;

  masterDb.get('SELECT id FROM restaurants WHERE db_file_path = ?', [req.dbFileName], (err, row) => {
    if (!row || err) {
      return res.status(404).json({ error: 'Restaurant not found' });
    }

    const status = is_online ? 1 : 0;
    const statusText = is_online ? 'ONLINE' : 'OFFLINE';

    masterDb.run('UPDATE restaurants SET is_online = ?, status = ? WHERE id = ?', [status, statusText, row.id], function (err) {
      if (err) return res.status(500).json({ error: err.message });
      res.json({ success: true, is_online: status });
    });
  });
});

// POS availability state machine + restaurant status toggle.
// Mounted AFTER the legacy routes so /menu and /logo routes are handled by legacy code,
// but /availability and /restaurant/status routes use the new posController.
app.use('/pos/api', require('./controllers/posController'));

// --- Legacy admin management endpoints (superadmin only) ---

app.get('/admin/api/restaurants', authenticateAdmin, (req, res) => {
  masterDb.all('SELECT id, restaurant_name, username, db_file_path, logo_url, is_online, lat, lng, address, assigned_id FROM restaurants', [], (err, rows) => {
    if (err) return res.status(500).json({ error: err.message });
    res.json({ success: true, restaurants: rows });
  });
});

app.post('/admin/api/restaurants', authenticateAdmin, async (req, res) => {
  const { restaurant_name, username, password, lat, lng, address, assigned_id } = req.body;
  if (!restaurant_name || !username || !password) {
    return res.status(400).json({ error: 'All fields are required' });
  }
  try {
    const password_hash = await bcrypt.hash(password, 10);
    const db_file_path = `${username.replace(/[^a-zA-Z0-9]/g, '_')}_pos.db`;

    // Helper promise for database query
    const queryDb = (query, params) => new Promise((resolve, reject) => {
      masterDb.get(query, params, (err, row) => {
        if (err) reject(err);
        else resolve(row);
      });
    });

    // Auto-generate assigned_id if not provided: FOODOTG, FOODOTG001, FOODOTG002, etc.
    let finalAssignedId = assigned_id || null;
    if (!finalAssignedId) {
      try {
        const row = await queryDb('SELECT MAX(CAST(REPLACE(assigned_id, "FOODOTG", "") AS INTEGER)) as maxId FROM restaurants WHERE assigned_id LIKE "FOODOTG%"', []);
        if (!row || row.maxId === null) {
          finalAssignedId = 'FOODOTG';
        } else {
          finalAssignedId = `FOODOTG${String(row.maxId + 1).padStart(3, '0')}`;
        }
      } catch (e) {
        finalAssignedId = 'FOODOTG';
      }
    }

    masterDb.run(
      'INSERT INTO restaurants (restaurant_name, username, password_hash, db_file_path, logo_url, is_online, lat, lng, address, assigned_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
      [restaurant_name, username, password_hash, db_file_path, 'Logo_Green_BG_3.png', 1, lat ?? null, lng ?? null, address || null, finalAssignedId],
      function (err) {
        if (err) return res.status(500).json({ error: 'Username might already exist.' });
        getRestaurantDb(db_file_path);
        res.json({ success: true, id: this.lastID });
      }
    );
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

app.put('/admin/api/restaurants/:id', authenticateAdmin, async (req, res) => {
  const restId = req.params.id;
  const { restaurant_name, username, password, lat, lng, address, assigned_id } = req.body;

  // Build dynamic update query to only update fields that are provided
  const updates = [];
  const params = [];

  updates.push('restaurant_name = ?');
  params.push(restaurant_name);

  updates.push('username = ?');
  params.push(username);

  if (password) {
    const password_hash = await bcrypt.hash(password, 10);
    updates.push('password_hash = ?');
    params.push(password_hash);
  }

  // Only update lat/lng/address/assigned_id if explicitly provided (not undefined)
  if (lat !== undefined) {
    updates.push('lat = ?');
    params.push(lat);
  }
  if (lng !== undefined) {
    updates.push('lng = ?');
    params.push(lng);
  }
  if (address !== undefined) {
    updates.push('address = ?');
    params.push(address);
  }
  if (assigned_id !== undefined) {
    updates.push('assigned_id = ?');
    params.push(assigned_id);
  }

  params.push(restId);

  masterDb.run(
    `UPDATE restaurants SET ${updates.join(', ')} WHERE id = ?`,
    params,
    function (err) {
      if (err) return res.status(500).json({ error: err.message });
      res.json({ success: true });
    }
  );
});

app.delete('/admin/api/restaurants/:id', authenticateAdmin, (req, res) => {
  const id = req.params.id;
  masterDb.get('SELECT db_file_path FROM restaurants WHERE id = ?', [id], (err, row) => {
    if (row && row.db_file_path && row.db_file_path !== 'FoodOTG.db') {
      const filePath = path.join(__dirname, row.db_file_path);
      if (fs.existsSync(filePath)) {
        try {
          fs.unlinkSync(filePath);
        } catch (e) {}
      }
    }
    masterDb.run('DELETE FROM restaurants WHERE id = ?', [id], function (err) {
      if (err) return res.status(500).json({ error: err.message });
      res.json({ success: true });
    });
  });
});

app.get('/admin/api/restaurant/:id/menu', authenticateAdmin, (req, res) => {
  const restId = req.params.id;
  masterDb.get('SELECT db_file_path FROM restaurants WHERE id = ?', [restId], (err, row) => {
    if (!row) return res.status(404).json({ error: 'Restaurant not found' });
    const rdb = getRestaurantDb(row.db_file_path);
    rdb.all('SELECT * FROM menu', [], (err, items) => {
      if (err) return res.status(500).json({ error: err.message });
      res.json({ success: true, menu: items });
    });
  });
});

app.post('/admin/api/restaurant/:id/menu', authenticateAdmin, (req, res) => {
  const restId = req.params.id;
  const { name, category, price, tax_rate, diet_type, image_url } = req.body;
  masterDb.get('SELECT db_file_path FROM restaurants WHERE id = ?', [restId], (err, row) => {
    if (!row) return res.status(404).json({ error: 'Restaurant not found' });
    const rdb = getRestaurantDb(row.db_file_path);
    const stmt = rdb.prepare(
      'INSERT INTO menu (name, category, price, tax_rate, diet_type, image_url) VALUES (?, ?, ?, ?, ?, ?)'
    );
    stmt.run(
      [name, category, parseFloat(price), parseFloat(tax_rate || 5), diet_type || 'Veg', image_url || 'Logo_Green_BG_3.png'],
      function (err) {
        if (err) return res.status(500).json({ error: err.message });
        res.json({ success: true, id: this.lastID });
      }
    );
    stmt.finalize();
  });
});

app.delete('/admin/api/restaurant/:id/menu/:itemId', authenticateAdmin, (req, res) => {
  const restId = req.params.id;
  masterDb.get('SELECT db_file_path FROM restaurants WHERE id = ?', [restId], (err, row) => {
    if (!row) return res.status(404).json({ error: 'Restaurant not found' });
    const rdb = getRestaurantDb(row.db_file_path);
    rdb.run('DELETE FROM menu WHERE id = ?', [req.params.itemId], function (err) {
      if (err) return res.status(500).json({ error: err.message });
      res.json({ success: true });
    });
  });
});

app.get('/admin/api/restaurant/:id/operators', authenticateAdmin, (req, res) => {
  const restId = req.params.id;
  masterDb.get('SELECT db_file_path FROM restaurants WHERE id = ?', [restId], (err, row) => {
    if (!row) return res.status(404).json({ error: 'Restaurant not found' });
    const rdb = getRestaurantDb(row.db_file_path);
    rdb.all('SELECT * FROM pos_users', [], (err, operators) => {
      if (err) return res.status(500).json({ error: err.message });
      res.json({ success: true, operators });
    });
  });
});

app.post('/admin/api/restaurant/:id/operators/:opId/approve', authenticateAdmin, (req, res) => {
  const { id, opId } = req.params;
  masterDb.get('SELECT db_file_path FROM restaurants WHERE id = ?', [id], (err, row) => {
    if (!row) return res.status(404).json({ error: 'Restaurant not found' });
    const rdb = getRestaurantDb(row.db_file_path);
    rdb.run('UPDATE pos_users SET status = "approved" WHERE id = ?', [opId], function (err) {
      if (err) return res.status(500).json({ error: err.message });
      res.json({ success: true });
    });
  });
});

app.delete('/admin/api/restaurant/:id/operators/:opId', authenticateAdmin, (req, res) => {
  const { id, opId } = req.params;
  masterDb.get('SELECT db_file_path FROM restaurants WHERE id = ?', [id], (err, row) => {
    if (!row) return res.status(404).json({ error: 'Restaurant not found' });
    const rdb = getRestaurantDb(row.db_file_path);
    rdb.run('DELETE FROM pos_users WHERE id = ?', [opId], function (err) {
      if (err) return res.status(500).json({ error: err.message });
      res.json({ success: true });
    });
  });
});

app.get('/admin/api/restaurant/:id/sales', authenticateAdmin, (req, res) => {
  const restId = req.params.id;
  masterDb.get('SELECT db_file_path FROM restaurants WHERE id = ?', [restId], (err, row) => {
    if (err || !row) return res.status(404).json({ error: 'Restaurant not found' });

    const rdb = getRestaurantDb(row.db_file_path);
    rdb.all('SELECT * FROM orders ORDER BY created_at DESC', [], (err, orders) => {
      if (err) return res.status(500).json({ error: err.message });

      const total_orders = orders.length;
      const total_revenue = orders.reduce((sum, o) => sum + (o.total || 0), 0);
      const avg_order_value = total_orders > 0 ? total_revenue / total_orders : 0;

      rdb.all(
        `SELECT t.order_id as orderId, o.payment_method as paymentMethod, o.total as orderTotal, o.created_at as createdAt, m.name as itemName, t.quantity, t.price
         FROM transactions t
         JOIN orders o ON t.order_id = o.id
         JOIN menu m ON t.item_id = m.id
         ORDER BY o.created_at DESC`,
        [],
        (err, transactions) => {
          if (err) {
            return res.json({ success: true, total_revenue, total_orders, avg_order_value, orders, transactions: [] });
          }
          res.json({ success: true, total_revenue, total_orders, avg_order_value, orders, transactions });
        }
      );
    });
  });
});

// --- Admin: Get Restaurant Details (for Edit) ---
app.get('/admin/api/restaurant/:id/details', authenticateAdmin, (req, res) => {
  const restId = req.params.id;
  masterDb.get(
    'SELECT id, restaurant_name, username, lat, lng, address, assigned_id, logo_url FROM restaurants WHERE id = ?',
    [restId],
    (err, row) => {
      if (err || !row) {
        return res.status(404).json({ error: 'Restaurant not found' });
      }
      res.json({
        success: true,
        id: row.id,
        restaurant_name: row.restaurant_name,
        username: row.username,
        lat: row.lat,
        lng: row.lng,
        address: row.address,
        assigned_id: row.assigned_id,
        logo_url: row.logo_url || ''
      });
    }
  );
});

// 404 catch-all for unknown API paths (JSON)
app.use('/api', (req, res) => {
  res.status(404).json({ error: 'Not found' });
});
app.use('/admin/api', (req, res) => {
  res.status(404).json({ error: 'Not found' });
});

// Content-Security-Policy headers
app.use((req, res, next) => {
  res.setHeader('Content-Security-Policy',
    "default-src 'self'; " +
    "script-src 'self' 'unsafe-inline' https://cdn.jsdelivr.net https://cdn.tailwindcss.com https://unpkg.com; " +
    "style-src 'self' 'unsafe-inline' https://cdn.jsdelivr.net https://fonts.googleapis.com; " +
    "font-src 'self' https://fonts.gstatic.com; " +
    "img-src 'self' data: https:; " +
    "connect-src 'self' https://nominatim.openstreetmap.org https://tile.openstreetmap.org;"
  );
  next();
});

// Input validation helpers
const VALID_PAYMENT_METHODS = ['cash', 'card', 'upi', 'online'];
const VALID_ORDER_TYPES = ['dine_in', 'walk_in', 'online'];

// --- POS API: validate order data ---
function validateOrderData({ paymentMethod, orderType, billedBy }) {
  if (paymentMethod && !VALID_PAYMENT_METHODS.includes(paymentMethod.toLowerCase())) {
    return { valid: false, message: 'Invalid payment method' };
  }
  if (orderType && !VALID_ORDER_TYPES.includes(orderType)) {
    return { valid: false, message: 'Invalid order type' };
  }
  if (billedBy && billedBy.length > 100) {
    return { valid: false, message: 'Billed by name too long' };
  }
  return { valid: true };
}app.use('/pos/api', (req, res) => {
  res.status(404).json({ error: 'Not found' });
});

// ============================================================================
// SERVER START
// ============================================================================

app.listen(port, () => {
  console.log('FoodOTG Platform running at:');
  console.log(`- Storefront: http://localhost:${port}/`);
  console.log(`- POS:        http://localhost:${port}/pos`);
  console.log(`- Admin:      http://localhost:${port}/admin`);
  console.log(`- Customer:   http://localhost:${port}/customer`);
  if (process.platform === 'win32' && process.env.NO_BROWSER_OPEN !== '1') {
    try {
      exec(`start http://localhost:${port}/admin`);
    } catch (e) {}
  }
});

