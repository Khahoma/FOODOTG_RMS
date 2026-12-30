const sqlite3 = require('sqlite3').verbose();
const path = require('path');

const masterDb = new sqlite3.Database(path.join(__dirname, 'master.db'));

masterDb.all('SELECT name FROM sqlite_master WHERE type="table"', (err, tables) => {
  if (err) {
    console.error('Error listing tables:', err);
  } else {
    console.log('Tables in master.db:');
    tables.forEach(t => console.log('  -', t.name));
  }
  masterDb.close();
});

// Check per-restaurant databases
const dbPath = path.join(__dirname, 'FoodOTG.db');
try {
  const db = new sqlite3.Database(dbPath);
  db.all('SELECT name FROM sqlite_master WHERE type="table"', (err2, tables2) => {
    if (err2) {
      console.error('Error with FoodOTG.db:', err2.message);
    } else {
      console.log('\nTables in FoodOTG.db:');
      tables2.forEach(t => console.log('  -', t.name));
    }
    db.close();
  });
} catch(e) {
  console.error('Could not open FoodOTG.db:', e.message);
}