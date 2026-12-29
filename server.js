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
app.use('/pos', express.static(path.join(__dirname, 'public')));

// Admin authentication middleware for /admin/api/* routes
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

// Serve admin panel as static files
app.use('/admin', express.static(path.join(__dirname, 'admin_public')));

const publicMainDir = path.join(__dirname, 'public_main');
if (fs.existsSync(publicMainDir)) {
  app.use(express.static(publicMainDir));
}

const adminPublicDir = path.join(__dirname, 'admin_public');
if (!fs.existsSync(adminPublicDir)) {
  fs.mkdirSync(adminPublicDir, { recursive: true });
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
});

const activeDatabases = {};
function getRestaurantDb(dbFileName) {
  if (!activeDatabases[dbFileName]) {
    const dbPath = path.join(__dirname, dbFileName);
    const db = new sqlite3.Database(dbPath);

    db.serialize(() => {
      db.run(
        `CREATE TABLE IF NOT EXISTS menu (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          name TEXT NOT NULL,
          category TEXT NOT NULL,
          price REAL NOT NULL,
          tax_rate REAL DEFAULT 5.0,
          diet_type TEXT DEFAULT 'Veg',
          image_url TEXT,
          status TEXT DEFAULT 'AVAILABLE'
        )`
      );
      db.run(
        `CREATE TABLE IF NOT EXISTS pos_users (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          name TEXT NOT NULL,
          phone TEXT UNIQUE NOT NULL,
          email TEXT UNIQUE NOT NULL,
          status TEXT DEFAULT 'pending',
          role TEXT DEFAULT 'operator'
        )`
      );
      // Migration: add role column to pre-existing pos_users tables
      db.run(`ALTER TABLE pos_users ADD COLUMN role TEXT DEFAULT 'operator'`, (err) => {
        if (err && !/duplicate column/i.test(err.message || '')) {
          console.error(`[DB MIGRATION] ${dbFileName}: role column error:`, err.message);
        }
        // Self-heal: if no admin exists, promote the first approved operator
        db.run(
          `UPDATE pos_users SET role = 'admin'
           WHERE id = (SELECT id FROM pos_users WHERE status = 'approved' ORDER BY id LIMIT 1)
             AND NOT EXISTS (SELECT 1 FROM pos_users WHERE role = 'admin')`,
          function (err2) {
            if (err2) {
              console.error(`[DB MIGRATION] ${dbFileName}: admin promotion error:`, err2.message);
            } else if (this.changes > 0) {
              console.log(`[DB MIGRATION] ${dbFileName}: promoted first approved user to admin`);
            }
          }
        );
      });
      db.run(
        `CREATE TABLE IF NOT EXISTS orders (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          customer_name TEXT,
          customer_phone TEXT,
          customer_email TEXT,
          total REAL NOT NULL,
          payment_method TEXT NOT NULL,
          billed_by TEXT,
          created_at DATETIME DEFAULT CURRENT_TIMESTAMP
        )`,
        () => {
          db.run(`ALTER TABLE orders ADD COLUMN customer_email TEXT`, (err) => {});
          db.run(`ALTER TABLE orders ADD COLUMN billed_by TEXT`, (err) => {});
        }
      );
      db.run(
        `CREATE TABLE IF NOT EXISTS transactions (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          order_id INTEGER,
          item_id INTEGER,
          quantity INTEGER,
          price REAL,
          FOREIGN KEY (order_id) REFERENCES orders(id),
          FOREIGN KEY (item_id) REFERENCES menu(id)
        )`
      );

      db.get('SELECT COUNT(*) as count FROM menu', (err, row) => {
        if (!err && row && row.count === 0) {
          const seed = [
            ['Classic Burger', 'Mains', 199.00, 5.0, 'NonVeg', 'https://via.placeholder.com/300x160?text=Burger'],
            ['Margherita Pizza', 'Mains', 299.00, 5.0, 'Veg', 'https://via.placeholder.com/300x160?text=Pizza'],
            ['Caesar Salad', 'Starters', 149.00, 5.0, 'Sathvik', 'https://via.placeholder.com/300x160?text=Salad'],
            ['French Fries', 'Starters', 99.00, 5.0, 'Veg', 'https://via.placeholder.com/300x160?text=Fries'],
            ['Iced Tea', 'Drinks', 79.00, 18.0, 'Sathvik', 'https://via.placeholder.com/300x160?text=Tea'],
            ['Chocolate Cake', 'Desserts', 129.00, 12.0, 'Veg', 'https://via.placeholder.com/300x160?text=Cake']
          ];
          const stmt = db.prepare(
            'INSERT INTO menu (name, category, price, tax_rate, diet_type, image_url) VALUES (?, ?, ?, ?, ?, ?)'
          );
          seed.forEach((item) => stmt.run(item));
          stmt.finalize();
        }
      });
    });

    activeDatabases[dbFileName] = db;
  }
  return activeDatabases[dbFileName];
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
    // Attach the user role from the JWT payload
    req.user = { role: decoded.role || 'operator' };
    next();
  });
}

// --- ADMIN API ENDPOINTS ---

app.post('/admin/api/login', (req, res) => {
  const { username, password } = req.body;
  masterDb.get('SELECT * FROM admin_users WHERE username = ?', [username], async (err, admin) => {
    if (err) return res.status(500).json({ error: err.message });
    if (!admin) return res.status(401).json({ error: 'Invalid admin credentials' });

    const match = await bcrypt.compare(password, admin.password_hash);
    if (!match) return res.status(401).json({ error: 'Invalid admin credentials' });

    const token = jwt.sign({ role: 'superadmin', username: admin.username }, JWT_SECRET, { expiresIn: '24h' });
    res.json({ success: true, token });
  });
});

app.get('/admin/api/restaurants', authenticateAdmin, (req, res) => {
  masterDb.all('SELECT id, restaurant_name, username, db_file_path, is_online FROM restaurants', [], (err, rows) => {
    if (err) return res.status(500).json({ error: err.message });
    res.json({ success: true, restaurants: rows });
  });
});

app.post('/admin/api/restaurants', authenticateAdmin, async (req, res) => {
  const { restaurant_name, username, password } = req.body;
  if (!restaurant_name || !username || !password) {
    return res.status(400).json({ error: 'All fields are required' });
  }
  try {
    const password_hash = await bcrypt.hash(password, 10);
    const db_file_path = `${username.replace(/[^a-zA-Z0-9]/g, '_')}_pos.db`;

    masterDb.run(
      'INSERT INTO restaurants (restaurant_name, username, password_hash, db_file_path, logo_url, is_online) VALUES (?, ?, ?, ?, ?, ?)',
      [restaurant_name, username, password_hash, db_file_path, 'Logo_Green_BG_3.png', 1],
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

app.put('/admin/api/restaurants/:id', authenticateAdmin, async (req, res) => {
  const restId = req.params.id;
  const { restaurant_name, username, password } = req.body;

  if (password) {
    const password_hash = await bcrypt.hash(password, 10);
    masterDb.run(
      'UPDATE restaurants SET restaurant_name = ?, username = ?, password_hash = ? WHERE id = ?',
      [restaurant_name, username, password_hash, restId],
      function (err) {
        if (err) return res.status(500).json({ error: err.message });
        res.json({ success: true });
      }
    );
  } else {
    masterDb.run(
      'UPDATE restaurants SET restaurant_name = ?, username = ? WHERE id = ?',
      [restaurant_name, username, restId],
      function (err) {
        if (err) return res.status(500).json({ error: err.message });
        res.json({ success: true });
      }
    );
  }
});

// --- STANDARD POS API ENDPOINTS ---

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
  res.json({ success: true, imageUrl: `/pos/uploads/${req.file.filename}` });
});

app.post('/pos/api/upload-menu', authenticateAndRouteDb, upload.single('menuFile'), (req, res) => {
  if (!req.file) return res.status(400).json({ success: false, error: 'No file uploaded' });

  const filePath = req.file.path;
  const fileExt = filePath.substring(filePath.lastIndexOf('.')).toLowerCase();

  // Read and parse the Excel/CSV file
  let records = [];

  if (fileExt === '.csv') {
    // Parse CSV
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
    // Parse Excel - simplified, requires libs like xlsx
    // For now, return a message indicating Excel parsing setup needed
    fs.unlinkSync(filePath);
    return res.status(501).json({
      success: false,
      error: 'Excel file parsing not yet configured. Please use CSV format for now.'
    });
  }

  // Insert records into menu database
  const rdb = getRestaurantDb(req.dbFileName);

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

    stmt.run([name, category, price, taxRate, dietType, imageUrl, 'AVAILABLE'], function(err) {
      if (err) {
        errorCount++;
      } else {
        successCount++;
      }
    });
    stmt.finalize();
  });

  // Wait for all inserts to complete, then respond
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
    masterDb.get('SELECT logo_url, is_online, restaurant_name FROM restaurants WHERE db_file_path = ?', [req.dbFileName], (err2, restaurantRow) => {
      if (err2 || !restaurantRow) {
        res.json({ restaurant: req.restaurantName, menu: rows, logo_url: '', is_online: true });
        return;
      }
      res.json({ restaurant: restaurantRow.restaurant_name || req.restaurantName, menu: rows, logo_url: restaurantRow.logo_url || '', is_online: restaurantRow.is_online !== undefined ? restaurantRow.is_online : 1 });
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
  // Check admin role - only admins can modify menu items
  if (!req.user || req.user.role !== 'admin') {
    return res.status(403).json({ error: 'Admin access required' });
  }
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
  masterDb.all('SELECT id, restaurant_name, is_online FROM restaurants', [], (err, rows) => {
    if (err) return res.status(500).json({ error: err.message });
    res.json({ success: true, restaurants: rows });
  });
});

app.get('/pos/api/restaurants', (req, res) => {
  masterDb.all('SELECT id, restaurant_name, is_online FROM restaurants', [], (err, rows) => {
    if (err) return res.status(500).json({ error: err.message });
    res.json({ success: true, restaurants: rows });
  });
});

// AD Banners for customer page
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
      // Include role in JWT token for frontend permission checks
      const token = jwt.sign(
        { id: restaurantId, restaurantName: row.restaurant_name, dbFile: row.db_file_path, role: user.role || 'operator' },
        JWT_SECRET,
        { expiresIn: '24h' }
      );
      res.json({ success: true, user: { id: user.id, name: user.name, email: user.email, role: user.role || 'operator' }, token });
    });
  });
});

app.post('/pos/api/orders', authenticateAndRouteDb, (req, res) => {
  const { customerName, customerPhone, customerEmail, billedBy, total, paymentMethod } = req.body;
  const stmt = req.db.prepare(
    'INSERT INTO orders (customer_name, customer_phone, customer_email, total, payment_method, billed_by) VALUES (?, ?, ?, ?, ?, ?)'
  );
  stmt.run([customerName || '', customerPhone || '', customerEmail || '', total, paymentMethod, billedBy || 'Admin'], function (err) {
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
        res.json({ success: true, orders, transactions });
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

// Update restaurant logo
app.post('/pos/api/restaurant/logo', authenticateAndRouteDb, (req, res) => {
  // Check admin role - only admins can update restaurant logo
  if (!req.user || req.user.role !== 'admin') {
    return res.status(403).json({ error: 'Admin access required' });
  }
  const { logo_url } = req.body;
  masterDb.get('SELECT id FROM restaurants WHERE db_file_path = ?', [req.dbFileName], (err, row) => {
    if (!row || err) {
      console.error('Failed to read restaurant info for logo update:', err);
      return res.status(404).json({ error: 'Restaurant not found' });
    }
    masterDb.run('UPDATE restaurants SET logo_url = ? WHERE id = ?', [logo_url, row.id], function(updateErr) {
      if (updateErr) {
        console.error('Failed to update logo in DB:', updateErr);
        return res.status(500).json({ error: 'Database error updating logo' });
      }
      res.json({ success: true });
    });
  });
});

// Get restaurant status (online/offline)
app.get('/pos/api/restaurant/status', authenticateAndRouteDb, (req, res) => {
  masterDb.get('SELECT is_online, restaurant_name, logo_url FROM restaurants WHERE db_file_path = ?', [req.dbFileName], (err, row) => {
    if (err || !row) {
      res.json({ success: true, is_online: true, restaurant: req.restaurantName, logo_url: '' });
      return;
    }
    res.json({ success: true, is_online: row.is_online !== undefined ? row.is_online : true, restaurant: req.restaurantName, logo_url: row.logo_url || '' });
  });
});

// Update restaurant status (online/offline)
app.put('/pos/api/restaurant/status', authenticateAndRouteDb, (req, res) => {
  // Check admin role - only admins can change restaurant status
  if (!req.user || req.user.role !== 'admin') {
    return res.status(403).json({ error: 'Admin access required' });
  }
  const { is_online } = req.body;
  masterDb.get('SELECT id FROM restaurants WHERE db_file_path = ?', [req.dbFileName], (err, row) => {
    if (!row || err) {
      console.error('Failed to read restaurant info for status update:', err);
      return res.status(404).json({ error: 'Restaurant not found' });
    }
    masterDb.run('UPDATE restaurants SET is_online = ? WHERE id = ?', [is_online, row.id], function(updateErr) {
      if (updateErr) {
        console.error('Failed to update status in DB:', updateErr);
        return res.status(500).json({ error: 'Database error updating status' });
      }
      res.json({ success: true });
    });
  });
});

// Logout endpoint for POS operators
app.post('/pos/api/logout', (req, res) => {
  res.json({ success: true, message: 'Logged out successfully' });
});

// ==========================================
//  CUSTOMER AUTHENTICATION ROUTES
// ==========================================

// OTP verification storage (in-memory for dev; use Redis in production)
let otpStore = {};

function generateOTP() {
  return Math.floor(100000 + Math.random() * 900000).toString();
}

// Mock SMS/Email adapter functions
function sendOTP(phone, email, channel) {
  const otp = generateOTP();
  if (channel === 'phone') {
    otpStore[phone] = { otp, expires: Date.now() + 5 * 60 * 1000 };
  } else if (channel === 'email') {
    otpStore[email] = { otp, expires: Date.now() + 5 * 60 * 1000 };
  }
  console.log(`${channel} OTP for ${phone || email}: ${otp} (expires in 5 min)`);
  return otp;
}

function verifyOTP(identifier, channel, code) {
  const store = otpStore[identifier];
  if (!store) return { valid: false, reason: 'No OTP sent' };
  if (Date.now() > store.expires) {
    delete otpStore[identifier];
    return { valid: false, reason: 'OTP expired' };
  }
  if (store.otp === code) {
    delete otpStore[identifier];
    return { valid: true };
  }
  return { valid: false, reason: 'Invalid OTP' };
}

// Customer Signup
app.post('/api/customer/signup', (req, res) => {
  const { name, phone, email, password } = req.body;
  if (!name || !phone || !email || !password) {
    return res.status(400).json({ error: 'All fields are required' });
  }

  // Check if user already exists
  masterDb.get('SELECT * FROM customers WHERE phone = ? OR email = ?', [phone, email], (err, existing) => {
    if (err) return res.status(500).json({ error: err.message });
    if (existing) return res.status(409).json({ error: 'Phone or email already registered' });

    bcrypt.hash(password, 10, (err, hash) => {
      if (err) return res.status(500).json({ error: err.message });

      // Send OTP for phone verification
      sendOTP(phone, null, 'phone');

      masterDb.run(
        `INSERT INTO customers (name, phone, email, password_hash, created_at) VALUES (?, ?, ?, ?, ?)`,
        [name, phone, email, hash, new Date()],
        function (err) {
          if (err) return res.status(500).json({ error: err.message });
          res.json({ success: true, message: 'Account created. OTP sent to phone for verification.' });
        }
      );
    });
  });
});

// Customer Login with OTP
app.post('/api/customer/login', (req, res) => {
  const { phoneOrEmail, code } = req.body;
  if (!phoneOrEmail || !code) {
    return res.status(400).json({ error: 'Phone/email and OTP required' });
  }

  const verify = verifyOTP(phoneOrEmail, phoneOrEmail.includes('@') ? 'email' : 'phone', code);
  if (!verify.valid) {
    return res.status(401).json({ error: verify.reason });
  }

  // Return JWT token
  masterDb.get('SELECT * FROM customers WHERE phone = ? OR email = ?', [phoneOrEmail, phoneOrEmail], (err, user) => {
    if (err || !user) return res.status(404).json({ error: 'User not found' });

    const token = jwt.sign(
      { customerId: user.id, role: 'customer', name: user.name, phone: user.phone, email: user.email },
      JWT_SECRET,
      { expiresIn: '24h' }
    );

    res.json({
      success: true,
      customer_token: token,
      token,
      customer: { id: user.id, name: user.name, phone: user.phone, email: user.email }
    });
  });
});

// Verify Customer Token Middleware
function authenticateCustomer(req, res, next) {
  const authHeader = req.headers['authorization'];
  if (!authHeader) return res.status(401).json({ error: 'Authorization header required' });

  const token = authHeader.split(' ')[1]; // Bearer <token>
  if (!token) return res.status(401).json({ error: 'Token required' });

  try {
    const decoded = jwt.verify(token, JWT_SECRET);
    // Only allow customer role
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

// Create orders table for customers if not exists
masterDb.run(`CREATE TABLE IF NOT EXISTS customer_orders (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  customer_id INTEGER NOT NULL,
  total REAL NOT NULL,
  restaurant_id INTEGER,
  status TEXT DEFAULT 'pending',
  payment_method TEXT,
  items TEXT, -- JSON string of items
  delivery_address TEXT,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP
)`);

// Submit order for customer (requires login)
app.post('/api/orders', authenticateCustomer, (req, res) => {
  const { total, items, restaurantId, restaurantName, customer } = req.body;

  if (!total || !items) {
    return res.status(400).json({ error: 'Total and items required' });
  }

  const itemsJson = JSON.stringify(items);

  masterDb.run(
    `INSERT INTO customer_orders (customer_id, total, restaurant_id, status, items, delivery_address) VALUES (?, ?, ?, ?, ?, ?)`,
    [req.customerId, total, restaurantId || null, 'pending', itemsJson, customer?.address || ''],
    function(err) {
      if (err) return res.status(500).json({ error: err.message });
      res.json({ success: true, orderId: this.lastID });
    }
  );
});

// Get customer orders
app.get('/api/customer/orders', authenticateCustomer, (req, res) => {
  masterDb.all(
    `SELECT * FROM customer_orders WHERE customer_id = ? ORDER BY created_at DESC`,
    [req.customerId],
    (err, orders) => {
      if (err) return res.status(500).json({ error: err.message });
      res.json({ success: true, orders });
    }
  );
});

// Customer Profile Routes
app.get('/api/customer/profile', authenticateCustomer, (req, res) => {
  res.json({ success: true, customer: req.customer });
});

app.put('/api/customer/profile', authenticateCustomer, (req, res) => {
  const { name, phone, email } = req.body;
  const updates = {};
  if (name) updates.name = name;
  if (phone) updates.phone = phone;
  if (email) updates.email = email;

  // If changing phone or email, require fresh OTP verification
  if ((phone && phone !== req.customer.phone) || (email && email !== req.customer.email)) {
    return res.status(400).json({ error: 'Changing phone/email requires fresh OTP verification. Use /api/customer/resend-otp' });
  }

  masterDb.run(
    `UPDATE customers SET name = COALESCE(?, name), phone = COALESCE(?, phone), email = COALESCE(?, email), updated_at = CURRENT_TIMESTAMP WHERE id = ?`,
    [updates.name, updates.phone, updates.email, req.customer.customerId],
    (err) => {
      if (err) return res.status(500).json({ error: err.message });
      res.json({ success: true, customer: { id: req.customer.customerId, name: updates.name || req.customer.name, phone: updates.phone || req.customer.phone, email: updates.email || req.customer.email } });
    }
  );
});

// Resend OTP endpoint
app.post('/api/customer/resend-otp', (req, res) => {
  const { phoneOrEmail } = req.body;
  if (!phoneOrEmail) return res.status(400).json({ error: 'Phone or email required' });

  // Determine channel
  const channel = phoneOrEmail.includes('@') ? 'email' : 'phone';
  sendOTP(phoneOrEmail, null, channel);

  res.json({ success: true, message: `OTP resent via ${channel}` });
});

// Serve customer front-end page
app.get('/customer', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'customer.html'));
});

// JWT cookie middleware (to be called after session middleware)
app.use((req, res, next) => {
  // This is a placeholder - in production, use express-session with httpOnly cookies
  next();
});

app.listen(port, () => {
  console.log('FoodOTG Platform running at:');
  console.log(`- POS:   http://localhost:${port}/pos`);
  console.log(`- Admin: http://localhost:${port}/admin`);
  console.log(`- Customer: http://localhost:${port}/customer`);
  if (process.platform === 'win32') {
    exec(`start http://localhost:${port}/admin`);
  }
});
