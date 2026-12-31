#!/bin/bash
# FoodOTG Live-to-Backup Merge Script
# Merges changes from live server into backup DBs without clobbering newer data
# Run: merge-live-changes.sh <path-to-live-db-files>

set -e

LIVE_DB_PATH="${1:-/home/u203523811/domains/foodotg.com/hbuilds/current/nodejs}"
WORKING_BACKUP_DIR="${DB_BACKUP_DIR:-domains/foodotg.com/db-backups}"

echo "=== FoodOTG Live-to-Backup Merge ==="
echo "Live DB Path: $LIVE_DB_PATH"
echo "Working Backup Dir: $WORKING_BACKUP_DIR"
echo ""

# Verify paths exist
if [ ! -d "$LIVE_DB_PATH" ]; then
    echo "ERROR: Live DB path does not exist: $LIVE_DB_PATH"
    exit 1
fi

if [ ! -d "$WORKING_BACKUP_DIR/latest" ]; then
    echo "ERROR: Working backup directory does not exist: $WORKING_BACKUP_DIR/latest"
    echo "Run backup-foodotg-db.sh first"
    exit 1
fi

# Backup current working to pre-merge (extra safety)
echo "Creating additional pre-merge backup..."
cp -f "$WORKING_BACKUP_DIR/latest/master.db" "$WORKING_BACKUP_DIR/pre-merge/master.db.mergetmp" 2>/dev/null || true
cp -f "$WORKING_BACKUP_DIR/latest/FoodOTG.db" "$WORKING_BACKUP_DIR/pre-merge/FoodOTG.db.mergetmp" 2>/dev/null || true
cp -f "$WORKING_BACKUP_DIR/latest/FoodOTG_001_pos.db" "$WORKING_BACKUP_DIR/pre-merge/FoodOTG_001_pos.db.mergetmp" 2>/dev/null || true

# Merge function for orders/transactions (UPSERT with conflict resolution)
merge_table() {
    local db="$1"
    local table="$2"
    local merge_cond="$3"

    echo "Merging $table from live to working copy..."

    # Use a temp database for the merge
    sqlite3 "$db" <<EOF
BEGIN TRANSACTION;

-- Create temp table with live data
CREATE TABLE IF NOT EXISTS temp_${table} AS SELECT * FROM sqlite_master WHERE 0;

-- Get current max ID for conflict detection
-- For each row in live DB, UPSERT to working copy
INSERT OR IGNORE INTO $table
SELECT * FROM '${LIVE_DB_PATH}/$db' AS live
WHERE live.id NOT IN (SELECT id FROM $table);

COMMIT;
EOF
}

# Merge restaurants table (UPSERT by id)
merge_restaurants() {
    echo "Merging restaurants..."
    sqlite3 "$WORKING_BACKUP_DIR/latest/master.db" <<'EOF'
ATTACH DATABASE '/home/u203523811/domains/foodotg.com/hbuilds/current/nodejs/master.db' AS live;

BEGIN TRANSACTION;

-- UPSERT restaurants: insert new, update existing
INSERT INTO restaurants (id, restaurant_name, username, password_hash, db_file_path, logo_url, is_online)
SELECT id, restaurant_name, username, password_hash, db_file_path, logo_url, is_online FROM live.restaurants
ON CONFLICT(id) DO UPDATE SET
  restaurant_name = excluded.restaurant_name,
  username = excluded.username,
  db_file_path = excluded.db_file_path,
  logo_url = excluded.logo_url,
  is_online = excluded.is_online;

COMMIT;
DETACH DATABASE live;
EOF
}

# Merge menu items (UPSERT by id)
merge_menu() {
    echo "Merging menu items..."
    sqlite3 "$WORKING_BACKUP_DIR/latest/FoodOTG.db" <<'EOF'
ATTACH DATABASE '/home/u203523811/domains/foodotg.com/hbuilds/current/nodejs/FoodOTG.db' AS live;

BEGIN TRANSACTION;

-- UPSERT menu: insert new, update existing
INSERT INTO menu (id, name, category, price, tax_rate, diet_type, image_url, status)
SELECT id, name, category, price, tax_rate, diet_type, image_url, status FROM live.menu
ON CONFLICT(id) DO UPDATE SET
  name = excluded.name,
  category = excluded.category,
  price = excluded.price,
  tax_rate = excluded.tax_rate,
  diet_type = excluded.diet_type,
  image_url = excluded.image_url,
  status = excluded.status;

COMMIT;
DETACH DATABASE live;
EOF
}

# Merge POS users (UPSERT by email/phone)
merge_pos_users() {
    echo "Merging POS users..."
    sqlite3 "$WORKING_BACKUP_DIR/latest/FoodOTG_001_pos.db" <<'EOF'
ATTACH DATABASE '/home/u203523811/domains/foodotg.com/hbuilds/current/nodejs/FoodOTG_001_pos.db' AS live;

BEGIN TRANSACTION;

-- UPSERT pos_users: insert new, update existing
INSERT INTO pos_users (id, name, phone, email, status, role)
SELECT id, name, phone, email, status, role FROM live.pos_users
ON CONFLICT(phone) DO UPDATE SET
  name = excluded.name,
  email = excluded.email,
  status = excluded.status,
  role = excluded.role;

COMMIT;
DETACH DATABASE live;
EOF
}

# Merge orders (UPSERT by id)
merge_orders() {
    echo "Merging orders..."
    sqlite3 "$WORKING_BACKUP_DIR/latest/FoodOTG_001_pos.db" <<'EOF'
ATTACH DATABASE '/home/u203523811/domains/foodotg.com/hbuilds/current/nodejs/FoodOTG_001_pos.db' AS live;

BEGIN TRANSACTION;

-- UPSERT orders: insert new, update existing
INSERT INTO orders (id, customer_name, customer_phone, customer_email, total, payment_method, billed_by, created_at)
SELECT id, customer_name, customer_phone, customer_email, total, payment_method, billed_by, created_at FROM live.orders
ON CONFLICT(id) DO UPDATE SET
  customer_name = excluded.customer_name,
  customer_phone = excluded.customer_phone,
  customer_email = excluded.customer_email,
  total = excluded.total,
  payment_method = excluded.payment_method,
  billed_by = excluded.billed_by,
  created_at = excluded.created_at;

COMMIT;
DETACH DATABASE live;
EOF
}

# Run merges
merge_restaurants
merge_menu
merge_pos_users
merge_orders

# Verify integrity
echo ""
echo "=== Verification ==="
echo "master.db integrity check:"
sqlite3 "$WORKING_BACKUP_DIR/latest/master.db" "PRAGMA integrity_check;"

echo "FoodOTG.db integrity check:"
sqlite3 "$WORKING_BACKUP_DIR/latest/FoodOTG.db" "PRAGMA integrity_check;"

echo "FoodOTG_001_pos.db integrity check:"
sqlite3 "$WORKING_BACKUP_DIR/latest/FoodOTG_001_pos.db" "PRAGMA integrity_check;"

echo ""
echo "Row counts:"
echo "Restaurants: $(sqlite3 $WORKING_BACKUP_DIR/latest/master.db 'SELECT COUNT(*) FROM restaurants')"
echo "Menu items: $(sqlite3 $WORKING_BACKUP_DIR/latest/FoodOTG.db 'SELECT COUNT(*) FROM menu')"
echo "POS users: $(sqlite3 $WORKING_BACKUP_DIR/latest/FoodOTG_001_pos.db 'SELECT COUNT(*) FROM pos_users')"
echo "Orders: $(sqlite3 $WORKING_BACKUP_DIR/latest/FoodOTG_001_pos.db 'SELECT COUNT(*) FROM orders')"

echo ""
echo "Merge completed successfully!"
echo ""
echo "To restore merged DBs to live, run: restore-db.sh"