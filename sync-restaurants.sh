#!/bin/bash
# FoodOTG Restaurant Sync Script
# Run on Hostinger SSH to sync restaurants from DEV to LIVE
# Usage: bash sync-restaurants.sh

set -e

echo "=== FoodOTG Restaurant Sync ==="
echo "This script will add the restaurants from POS_DEV to the live database"
echo ""

# Determine the correct directory
cd /home/u203523811/domains/foodotg.com/hbuilds/current/nodejs 2>/dev/null || \
cd /home/u203523811/domains/foodotg.com/public_html 2>/dev/null || \
cd "$(dirname "$0")"

echo "Working directory: $(pwd)"
echo ""

# Backup current database
TIMESTAMP=$(date +%Y%m%d_%H%M%S)
if [ -f "master.db" ]; then
    cp master.db master.db.backup.$TIMESTAMP
    echo "✓ Created backup: master.db.backup.$TIMESTAMP"
else
    echo "✗ master.db not found!"
    exit 1
fi

# List current restaurants
echo ""
echo "Current restaurants in database:"
sqlite3 master.db "SELECT id, restaurant_name, is_online FROM restaurants;" 2>/dev/null || echo "Could not read restaurants"

echo ""
echo "Adding restaurants from POS_DEV..."

# Add restaurants
sqlite3 master.db <<'EOF'
INSERT OR REPLACE INTO restaurants (id, restaurant_name, username, password_hash, db_file_path, logo_url, is_online) VALUES
(1, 'FoodOTG , Utkal Cinema Hall ROAD', 'FooDOTG', '$2b$10$i80hEAjT7pfxNzvLVh9e4e/JovWVf/tVT2Gqlo55nAR5gJUf9.1sK', 'FoodOTG_pos.db', '/uploads/1798647805075.png', 1),
(2, 'FoodOTG , Lanjipali Road', 'FoodOTG:001', '$2b$10$BqJNzs/5.RBNwWc8XlB42.78oydgmAdnIg7BRFVZl0W5rOCxHpxGm', 'FoodOTG_001_pos.db', '/uploads/1798630243602.png', 1);
EOF

echo "✓ Added restaurants"

# Add columns if missing
echo ""
echo "Running schema migrations..."
sqlite3 master.db "ALTER TABLE restaurants ADD COLUMN logo_url TEXT;" 2>/dev/null || echo "  (logo_url column already exists or no error)"
sqlite3 master.db "ALTER TABLE restaurants ADD COLUMN is_online INTEGER DEFAULT 1;" 2>/dev/null || echo "  (is_online column already exists or no error)"

# Create restaurant DB files if they don't exist
for db in FoodOTG_pos.db FoodOTG_001_pos.db; do
    if [ ! -f "$db" ]; then
        echo "Creating $db..."
        sqlite3 "$db" "CREATE TABLE IF NOT EXISTS menu (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT, category TEXT, price REAL, tax_rate REAL DEFAULT 5.0, diet_type TEXT DEFAULT 'Veg', image_url TEXT, status TEXT DEFAULT 'AVAILABLE');"
        sqlite3 "$db" "CREATE TABLE IF NOT EXISTS pos_users (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT, phone TEXT UNIQUE, email TEXT UNIQUE, status TEXT DEFAULT 'pending', role TEXT DEFAULT 'operator');"
        sqlite3 "$db" "CREATE TABLE IF NOT EXISTS orders (id INTEGER PRIMARY KEY AUTOINCREMENT, customer_name TEXT, customer_phone TEXT, customer_email TEXT, total REAL NOT NULL, payment_method TEXT NOT NULL, billed_by TEXT, created_at DATETIME DEFAULT CURRENT_TIMESTAMP);"
        sqlite3 "$db" "CREATE TABLE IF NOT EXISTS transactions (id INTEGER PRIMARY KEY AUTOINCREMENT, order_id INTEGER, item_id INTEGER, quantity INTEGER, price REAL, FOREIGN KEY (order_id) REFERENCES orders(id), FOREIGN KEY (item_id) REFERENCES menu(id));"
    fi
done

# Add columns to restaurant DBs
for db in FoodOTG_pos.db FoodOTG_001_pos.db; do
    if [ -f "$db" ]; then
        sqlite3 "$db" "ALTER TABLE menu ADD COLUMN status TEXT DEFAULT 'AVAILABLE';" 2>/dev/null || true
        sqlite3 "$db" "ALTER TABLE menu ADD COLUMN tax_rate REAL DEFAULT 5.0;" 2>/dev/null || true
        sqlite3 "$db" "ALTER TABLE menu ADD COLUMN diet_type TEXT DEFAULT 'Veg';" 2>/dev/null || true
        sqlite3 "$db" "ALTER TABLE menu ADD COLUMN image_url TEXT;" 2>/dev/null || true
        sqlite3 "$db" "ALTER TABLE pos_users ADD COLUMN role TEXT DEFAULT 'operator';" 2>/dev/null || true
        sqlite3 "$db" "ALTER TABLE orders ADD COLUMN customer_email TEXT;" 2>/dev/null || true
        sqlite3 "$db" "ALTER TABLE orders ADD COLUMN billed_by TEXT;" 2>/dev/null || true
    fi
done

echo "✓ Schema migrations complete"

# Verification
echo ""
echo "=== Verification ==="
echo "Restaurants:"
sqlite3 master.db "SELECT id, restaurant_name, is_online FROM restaurants;"

echo ""
echo "Database integrity:"
sqlite3 master.db "PRAGMA integrity_check;" || echo "Integrity check failed"

echo ""
echo "=== Next Steps ==="
echo "1. In hPanel, restart Node.js: Node.js > foodotg.com > Restart"
echo "   OR run: pm2 restart foodotg-pos"
echo "2. Test at: https://www.foodotg.com/pos/"
echo ""
echo "Sync completed successfully!"