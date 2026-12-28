const sqlite3 = require('sqlite3');

const db = sqlite3.verbose().Database('./master.db');

db.serialize(() => {
  db.all('PRAGMA table_info(restaurants)', [], (err, rows) => {
    if (err) console.log('Error:', err);
    else console.log('Restaurants table columns:', JSON.stringify(rows, null, 2));
  });

  db.all('SELECT * FROM restaurants', [], (err, rows) => {
    if (err) console.log('Error:', err);
    else console.log('\nRestaurant rows:', JSON.stringify(rows, null, 2));
  });
});

db.close();