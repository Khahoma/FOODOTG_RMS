#!/bin/bash
# FoodOTG DB Rollback Script
# One-command rollback in case of failed merge/restore
# Restores from pre-merge backup

set -e

LIVE_DB_PATH="${LIVE_DB_PATH:-/home/u203523811/domains/foodotg.com/hbuilds/current/nodejs}"
WORKING_BACKUP_DIR="${DB_BACKUP_DIR:-domains/foodotg.com/db-backups}"

echo "=== FoodOTG Database Rollback ==="
echo "Target Path: $LIVE_DB_PATH"
echo "Rollback Source: $WORKING_BACKUP_DIR/pre-merge"
echo ""

# Verify pre-merge backup exists
if [ ! -d "$WORKING_BACKUP_DIR/pre-merge" ]; then
    echo "ERROR: Pre-merge backup does not exist: $WORKING_BACKUP_DIR/pre-merge"
    echo "Run backup-foodotg-db.sh before any merge to enable rollback"
    exit 1
fi

# List DB files to rollback
DB_FILES=("master.db" "FoodOTG.db" "FoodOTG_001_pos.db" "FoodOTG_pos.db")

echo "DB files in pre-merge backup:"
for db in "${DB_FILES[@]}"; do
    if [ -f "$WORKING_BACKUP_DIR/pre-merge/$db" ]; then
        echo "  ✓ $db"
    else
        echo "  ✗ $db (missing)"
    fi
done

echo ""
echo "Restoring from pre-merge backup..."

# Restore each DB file
for db in "${DB_FILES[@]}"; do
    if [ -f "$WORKING_BACKUP_DIR/pre-merge/$db" ]; then
        # Remove WAL/SHM files first
        rm -f "$LIVE_DB_PATH/${db}-wal" 2>/dev/null || true
        rm -f "$LIVE_DB_PATH/${db}-shm" 2>/dev/null || true

        cp -f "$WORKING_BACKUP_DIR/pre-merge/$db" "$LIVE_DB_PATH/$db"
        echo "  Restored: $db"
    fi
done

# Verification
echo ""
echo "=== Verification ==="
echo "Row counts in restored databases:"
if [ -f "$LIVE_DB_PATH/master.db" ]; then
    echo "Restaurants: $(sqlite3 $LIVE_DB_PATH/master.db 'SELECT COUNT(*) FROM restaurants' 2>/dev/null || echo 'N/A')"
else
    echo "master.db not found"
fi

if [ -f "$LIVE_DB_PATH/FoodOTG_001_pos.db" ]; then
    echo "POS users: $(sqlite3 $LIVE_DB_PATH/FoodOTG_001_pos.db 'SELECT COUNT(*) FROM pos_users' 2>/dev/null || echo 'N/A')"
fi

if [ -f "$LIVE_DB_PATH/FoodOTG.db" ]; then
    echo "Menu items: $(sqlite3 $LIVE_DB_PATH/FoodOTG.db 'SELECT COUNT(*) FROM menu' 2>/dev/null || echo 'N/A')"
fi

echo ""
echo "=== CRITICAL: POST-ROLLBACK ACTIONS ==="
echo "1. In hPanel, go to Node.js > foodotg.com > Restart"
echo "2. Verify at https://www.foodotg.com/pos/"
echo ""
echo "Rollback completed!"