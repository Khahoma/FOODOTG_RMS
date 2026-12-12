const express = require('express');
const sqlite3 = require('sqlite3').verbose();
const path = require('path');
const multer = require('multer');
const fs = require('fs');

const app = express();
// Use Hostinger's assigned port or default to 3000
const port = process.env.PORT || 3000;

app.use(express.json());
// Serve static assets from this public directory
app.use(express.static(__dirname));

// Configure multer for file uploads
const uploadDir = path.join(__dirname, 'uploads');
if (!fs.existsSync(uploadDir)) {
  fs.mkdirSync(uploadDir, { recursive: true });
}

const storage = multer.diskStorage({
  destination: function (req, file, cb) {
    cb(null, uploadDir);
  },
  filename: function (req, file, cb) {
    const uniqueSuffix = Date.now() + '-' + Math.round(Math.random() * 1E9);
    cb(null, file.fieldname + '-' + uniqueSuffix + path.extname(file.originalname));
  }
});

const upload = multer({ storage: storage });

// Store SQLite database file in project root
const dbPath = path.join(__dirname, 'pos_database.db');
const db = new sqlite3.Database(dbPath);

db.serialize(() => {
  db.run(`CREATE TABLE IF NOT EXISTS restaurant (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    logo_url TEXT,
    address TEXT,
    phone TEXT
  )`);

  db.get('SELECT COUNT(*) as count FROM restaurant', (err, row) => {
    if (!err && row && row.count === 0) {
      db.run('INSERT INTO restaurant (name, logo_url) VALUES (?, ?)', ['FoodOTG', 'https://via.placeholder.com/100']);
    }
  });

  db.run(`CREATE TABLE IF NOT EXISTS menu (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    category TEXT NOT NULL,
    price REAL NOT NULL,
    tax_rate REAL DEFAULT 5.0,
    diet_type TEXT DEFAULT 'Veg',
    image_url TEXT
  )`);

  db.run(`CREATE TABLE IF NOT EXISTS orders (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    total REAL NOT NULL,
    payment_method TEXT NOT NULL,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
  )`);

  db.get('SELECT COUNT(*) as count FROM menu', (err, row) => {
    if (!err && row && row.count === 0) {
      const seed = [
        ['Classic Burger', 'Mains', 199.00, 5.0, 'NonVeg', 'https://via.placeholder.com/150?text=Burger'],
        ['Margherita Pizza', 'Mains', 299.00, 5.0, 'Veg', 'https://via.placeholder.com/150?text=Pizza'],
        ['Caesar Salad', 'Starters', 149.00, 5.0, 'Sathvik', 'https://via.placeholder.com/150?text=Salad'],
        ['French Fries', 'Starters', 99.00, 5.0, 'Veg', 'https://via.placeholder.com/150?text=Fries'],
        ['Iced Tea', 'Drinks', 79.00, 18.0, 'Sathvik', 'https://via.placeholder.com/150?text=Tea'],
        ['Chocolate Cake', 'Desserts', 129.00, 12.0, 'Veg', 'https://via.placeholder.com/150?text=Cake']
      ];

      const stmt = db.prepare('INSERT INTO menu (name, category, price, tax_rate, diet_type, image_url) VALUES (?, ?, ?, ?, ?, ?)');
      seed.forEach(item => stmt.run(item));
      stmt.finalize();
    }
  });
});

app.get('/pos/api/menu', (req, res) => {
  db.get('SELECT name, logo_url FROM restaurant LIMIT 1', (err, rest) => {
    if (err) return res.status(500).json({ error: err.message });
    db.all('SELECT * FROM menu', [], (err, rows) => {
      if (err) return res.status(500).json({ error: err.message });
      res.json({
        menu: rows,
        restaurant: rest ? rest.name : 'FoodOTG',
        logo_url: rest ? rest.logo_url : ''
      });
    });
  });
});

app.post('/pos/api/menu', (req, res) => {
  const { name, category, price, tax_rate, diet_type, image_url } = req.body;
  const stmt = db.prepare('INSERT INTO menu (name, category, price, tax_rate, diet_type, image_url) VALUES (?, ?, ?, ?, ?, ?)');
  stmt.run([name, category, parseFloat(price), parseFloat(tax_rate) || 5, diet_type || 'Veg', image_url || 'https://via.placeholder.com/150'], function(err) {
    if (err) return res.status(500).json({ error: err.message });
    res.json({ success: true, id: this.lastID });
  });
});

app.put('/pos/api/menu/:id', (req, res) => {
  const { name, category, price, tax_rate, diet_type, image_url } = req.body;
  const stmt = db.prepare('UPDATE menu SET name = ?, category = ?, price = ?, tax_rate = ?, diet_type = ?, image_url = ? WHERE id = ?');
  stmt.run([name, category, parseFloat(price), parseFloat(tax_rate) || 5, diet_type || 'Veg', image_url || 'https://via.placeholder.com/150', req.params.id], function(err) {
    if (err) return res.status(500).json({ error: err.message });
    res.json({ success: true });
  });
});

app.post('/pos/api/orders', (req, res) => {
  const { total, paymentMethod } = req.body;
  const stmt = db.prepare('INSERT INTO orders (total, payment_method) VALUES (?, ?)');
  stmt.run([total, paymentMethod], function(err) {
    if (err) return res.status(500).json({ error: err.message });
    res.json({ success: true, orderId: this.lastID });
  });
});

app.post('/pos/api/upload', upload.single('image'), (req, res) => {
  if (!req.file) {
    return res.status(400).json({ success: false, error: 'No file uploaded' });
  }
  const baseUrl = `${req.protocol}://${req.get('host')}`;
  const imageUrl = `${baseUrl}/uploads/${req.file.filename}`;
  res.json({ success: true, imageUrl: imageUrl });
});

app.post('/pos/api/restaurant/logo', (req, res) => {
  const { logo_url } = req.body;
  db.run('UPDATE restaurant SET logo_url = ? WHERE id = 1', [logo_url], function(err) {
    if (err) return res.status(500).json({ success: false, error: err.message });
    res.json({ success: true });
  });
});

app.listen(port, () => {
  console.log(`Server listening on port ${port}`);
});
