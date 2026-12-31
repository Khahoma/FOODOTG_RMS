#!/bin/bash
# FoodOTG DB Restore Script
# Post-deploy restore: copies merged working DBs to active hbuilds snapshot
# Run after deployment to apply changes

set -e

LIVE_DB_PATH="${LIVE_DB_PATH:-/home/u203523811/domains/foodotg.com/hbuilds/current/nodejs}"
WORKING_BACKUP_DIR="${DB_BACKUP_DIR:-domains/foodotg.com/db-backups}"

echo "=== FoodOTG Database Restore ==="
echo "Target Path: $LIVE_DB_PATH"
echo "Working Backup Dir: $WORKING_BACKUP_DIR"
echo ""

# Verify paths exist
if [ ! -d "$WORKING_BACKUP_DIR/latest" ]; then
    echo "ERROR: Working backup directory does not exist: $WORKING_BACKUP_DIR/latest"
    echo "Run backup-foodotg-db.sh first"
    exit 1
fi

# List DB files to restore
DB_FILES=("master.db" "FoodOTG.db" "FoodOTG_001_pos.db" "FoodOTG_pos.db")

# Check each DB file
for db in "${DB_FILES[@]}"; do
    if [ -f "$WORKING_BACKUP_DIR/latest/$db" ]; then
        echo "Found: $db"
    else
        echo "Missing: $db (will skip)"
    fi
done

echo ""
echo "=== Restoration Process ==="

# Note: Hostinger requires PM2 restart to apply DB changes
echo "This script will prepare the DB files for restoration."
echo "Post-restore action required: Restart Node.js application via hPanel"
echo ""

# Copy DB files to target location
echo "Copying DB files..."
for db in "${DB_FILES[@]}"; do
    if [ -f "$WORKING_BACKUP_DIR/latest/$db" ]; then
        # Remove existing -wal and -shm first (to avoid stale handles)
        rm -f "$LIVE_DB_PATH/${db}-wal" 2>/dev/null || true
        rm -f "$LIVE_DB_PATH/${db}-shm" 2>/dev/null || true

        # Copy the database file
        cp -f "$WORKING_BACKUP_DIR/latest/$db" "$LIVE_DB_PATH/$db"
        echo "  Restored: $db"
    fi
done

# Run fix-pos.sh for schema migrations and fixes
echo ""
echo "Running fix-pos.sh for schema migrations..."
if [ -f "fix-pos.sh" ]; then
    cd "$LIVE_DB_PATH" 2>/dev/null || cd /home/u203523811/domains/foodotg.com/public_html 2>/dev/null || true
    bash /home/u203523811/domains/foodotg.com/hbuilds/current/nodejs/fix-pos.sh 2>/dev/null || \
    bash /home/u203523811/domains/foodotg.com/public_html/fix-pos.sh 2>/dev/null || \
    echo "  fix-pos.sh not found or not executable"
else
    # Run fix-pos.sh from current location
    if [ -f "fix-pos.sh" ]; then
        bash fix-pos.sh
    fi
fi

# Verification
echo ""
echo "=== Verification ==="
echo "DB files in target:"
ls -la "$LIVE_DB_PATH"/*.db 2>/dev/null || echo "  (no DB files found)"

echo ""
echo "Row counts in restored databases:"
if [ -f "$LIVE_DB_PATH/master.db" ]; then
    echo "Restaurants: $(sqlite3 $LIVE_DB_PATH/master.db 'SELECT COUNT(*) FROM restaurants' 2>/dev/null || echo 'N/A')"
else
    echo "master.db not found"
fi

if [ -f "$LIVE_DB_PATH/FoodOTG_001_pos.db" ]; then
    echo "POS users: $(sqlite3 $LIVE_DB_PATH/FoodOTG_001_pos.db 'SELECT COUNT(*) FROM pos_users' 2>/dev/null || echo 'N/A')"
    echo "Orders: $(sqlite3 $LIVE_DB_PATH/FoodOTG_001_pos.db 'SELECT COUNT(*) FROM orders' 2>/dev/null || echo 'N/A')"
fi

if [ -f "$LIVE_DB_PATH/FoodOTG.db" ]; then
    echo "Menu items: $(sqlite3 $LIVE_DB_PATH/FoodOTG.db 'SELECT COUNT(*) FROM menu' 2>/dev/null || echo 'N/A')"
fi

echo ""
echo "=== INTEGRITY CHECK ==="
for db in "${DB_FILES[@]}"; do
    if [ -f "$LIVE_DB_PATH/$db" ]; then
        result=$(sqlite3 "$LIVE_DB_PATH/$db" "PRAGMA integrity_check;" 2>/dev/null)
        if [ "$result" = "ok" ]; then
            echo "✓ $db: OK"
        else
            echo "✗ $db: FAILED - $result"
        fi
    fi
done

echo ""
echo "=== CRITICAL: POST-RESTORE ACTIONS ==="
echo "1. In hPanel, go to Node.js > foodotg.com > Restart"
echo "2. Verify at https://www.foodotg.com/pos/"
echo "3. Test restaurant selection"
echo ""
echo "Restore completed!"