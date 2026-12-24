const express = require('express');
const sqlite3 = require('sqlite3').verbose();
const path = require('path');
const bcrypt = require('bcrypt');
const jwt = require('jsonwebtoken');
const { exec } = require('child_process');
const multer = require('multer');
const fs = require('fs');

const app = express();
const port = process.env.PORT || 3000;
const JWT_SECRET = process.env.JWT_SECRET || 'your_super_secret_key_change_this';

app.use(express.json());
app.use('/pos', express.static(path.join(__dirname, 'public')));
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
  masterDb.run(`ALTER TABLE restaurants ADD COLUMN location TEXT`, (err) => {});
  masterDb.run('UPDATE restaurants SET location = "Main Street" WHERE location IS NULL', (err) => {});

  masterDb.get('SELECT COUNT(*) as count FROM restaurants', async (err, row) => {
    if (!err && row && row.count === 0) {
      const hashedPassword = await bcrypt.hash('FoodOTG#0506', 10);
      masterDb.run(
        'INSERT INTO restaurants (restaurant_name, username, password_hash, db_file_path, logo_url, is_online, location) VALUES (?, ?, ?, ?, ?, ?, ?)',
        ['Cafe FoodOTG', 'FooDOTG', hashedPassword, 'FoodOTG.db', 'Logo_Green_BG_3.png', 1, 'Main Street']
      );
    }
  });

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
      db.run(`ALTER TABLE menu ADD COLUMN status TEXT DEFAULT 'AVAILABLE'`, (err) => {});
      db.run(
        `CREATE TABLE IF NOT EXISTS pos_users (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          name TEXT NOT NULL,
          phone TEXT UNIQUE NOT NULL,
          email TEXT UNIQUE NOT NULL,
          status TEXT DEFAULT 'pending'
        )`
      );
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
    req.restaurantName = 'Cafe FoodOTG';
    req.dbFileName = 'FoodOTG.db';
    req.db = getRestaurantDb('FoodOTG.db');
    return next();
  }

  const token = authHeader.split(' ')[1];
  jwt.verify(token, JWT_SECRET, (err, decoded) => {
    if (err) return res.status(403).json({ error: 'Failed to authenticate token' });
    req.restaurantName = decoded.restaurantName;
    req.dbFileName = decoded.dbFile;
    req.db = getRestaurantDb(decoded.dbFile);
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

app.get('/admin/api/restaurants', (req, res) => {
  masterDb.all('SELECT id, restaurant_name, username, db_file_path, is_online FROM restaurants', [], (err, rows) => {
    if (err) return res.status(500).json({ error: err.message });
    res.json({ success: true, restaurants: rows });
  });
});

app.post('/admin/api/restaurants', async (req, res) => {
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

app.delete('/admin/api/restaurants/:id', (req, res) => {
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

app.get('/admin/api/restaurant/:id/menu', (req, res) => {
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

app.post('/admin/api/restaurant/:id/menu', (req, res) => {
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

// Update menu item status (OVER/AVAILABLE) - Admin endpoint
app.put('/admin/api/restaurant/:id/menu/:itemId/status', (req, res) => {
  const { id, itemId } = req.params;
  const { status } = req.body;
  if (!['AVAILABLE', 'OVER'].includes(status)) {
    return res.status(400).json({ error: 'Invalid status' });
  }
  masterDb.get('SELECT db_file_path FROM restaurants WHERE id = ?', [id], (err, row) => {
    if (!row) return res.status(404).json({ error: 'Restaurant not found' });
    const rdb = getRestaurantDb(row.db_file_path);
    rdb.run('UPDATE menu SET status = ? WHERE id = ?', [status, itemId], function(err) {
      if (err) return res.status(500).json({ error: err.message });
      res.json({ success: true, status });
    });
  });
});

app.get('/admin/api/restaurant/:id/operators', (req, res) => {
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

app.post('/admin/api/restaurant/:id/operators/:opId/approve', (req, res) => {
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

app.delete('/admin/api/restaurant/:id/operators/:opId', (req, res) => {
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

app.get('/admin/api/restaurant/:id/sales', (req, res) => {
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

app.put('/admin/api/restaurants/:id', async (req, res) => {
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

// Toggle menu item status (OVER/AVAILABLE)
app.put('/pos/api/menu/:id/status', authenticateAndRouteDb, (req, res) => {
  const { status } = req.body;
  if (!['AVAILABLE', 'OVER'].includes(status)) {
    return res.status(400).json({ error: 'Invalid status. Must be AVAILABLE or OVER' });
  }
  req.db.run('UPDATE menu SET status = ? WHERE id = ?', [status, req.params.id], function(err) {
    if (err) return res.status(500).json({ error: err.message });
    res.json({ success: true, status });
  });
});

app.get('/api/restaurants', (req, res) => {
  masterDb.all('SELECT id, restaurant_name, is_online, location FROM restaurants', [], (err, rows) => {
    if (err) return res.status(500).json({ error: err.message });
    res.json({ success: true, restaurants: rows });
  });
});

app.get('/pos/api/restaurants', (req, res) => {
  masterDb.all('SELECT id, restaurant_name, is_online, location FROM restaurants', [], (err, rows) => {
    if (err) return res.status(500).json({ error: err.message });
    res.json({ success: true, restaurants: rows });
  });
});

// Customer website - restaurant info by ID
app.get('/pos/api/restaurant/info', (req, res) => {
  const dbId = req.query.dbId;
  if (!dbId) {
    return res.json({ success: true, restaurant: 'FoodOTG', logo_url: '', is_online: true, menu: [] });
  }
  masterDb.get('SELECT restaurant_name, logo_url, db_file_path FROM restaurants WHERE id = ?', [dbId], (err, row) => {
    if (err || !row) {
      return res.json({ success: true, restaurant: 'FoodOTG', logo_url: '' });
    }
    const db = getRestaurantDb(row.db_file_path);
    db.all('SELECT * FROM menu WHERE status = "AVAILABLE"', [], (err2, items) => {
      res.json({ success: true, restaurant: row.restaurant_name, logo_url: row.logo_url || '', menu: items });
    });
  });
});

// Serve customer website
app.get('/customer', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'customer', 'index.html'));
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
  masterDb.get('SELECT db_file_path FROM restaurants WHERE id = ?', [restaurantId], (err, row) => {
    if (!row) return res.status(404).json({ error: 'Restaurant not found' });
    const rdb = getRestaurantDb(row.db_file_path);
    rdb.get('SELECT * FROM pos_users WHERE email = ? AND phone = ?', [email, phone], (err, user) => {
      if (err || !user) return res.status(401).json({ error: 'Operator not found' });
      if (user.status !== 'approved') return res.status(403).json({ error: 'Account pending admin authorization / OTP approval.' });
      res.json({ success: true, user });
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
  const { logo_url } = req.body;
  masterDb.get('SELECT id FROM restaurants WHERE db_file_path = ?', [req.dbFileName], (err, row) => {
    if (!row || err) return res.status(404).json({ error: 'Restaurant not found' });

    masterDb.run('UPDATE restaurants SET logo_url = ? WHERE id = ?', [logo_url, row.id], function(updateErr) {
      if (updateErr) return res.status(500).json({ error: updateErr.message });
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
  const { is_online } = req.body;
  masterDb.get('SELECT id FROM restaurants WHERE db_file_path = ?', [req.dbFileName], (err, row) => {
    if (!row || err) return res.status(404).json({ error: 'Restaurant not found' });

    masterDb.run('UPDATE restaurants SET is_online = ? WHERE id = ?', [is_online, row.id], function(updateErr) {
      if (updateErr) return res.status(500).json({ error: updateErr.message });

      // Auto-reset menu items to AVAILABLE when restaurant goes online
      if (is_online === 1 || is_online === true) {
        const db = getRestaurantDb(req.dbFileName);
        db.run('UPDATE menu SET status = "AVAILABLE"', (resetErr) => {
          console.log(`Menu items auto-reset for restaurant ${row.id}`);
        });
      }

      res.json({ success: true, is_online });
    });
  });
});

// Logout endpoints
app.post('/pos/api/logout', (req, res) => {
  res.json({ success: true, message: 'Logged out successfully' });
});

app.post('/admin/api/logout', (req, res) => {
  res.json({ success: true, message: 'Admin logged out successfully' });
});

app.listen(port, () => {
  console.log('FoodOTG Platform running at:');
  console.log(`- POS:   http://localhost:${port}/pos`);
  console.log(`- Admin: http://localhost:${port}/admin`);
  if (process.platform === 'win32') {
    exec(`start http://localhost:${port}/admin`);
  }
});
