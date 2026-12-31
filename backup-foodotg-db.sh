#!/bin/bash
# FoodOTG DB Backup Script
# Run BEFORE any deploy or schema/data patch
# Creates timestamped snapshots + WAL-safe backups

set -e

# Configuration
DB_BACKUP_DIR="${DB_BACKUP_DIR:-domains/foodotg.com/db-backups}"
TIMESTAMP=$(date +%Y%m%d_%H%M%S)
DB_FILES=("master.db" "FoodOTG.db" "FoodOTG_001_pos.db" "FoodOTG_pos.db")

echo "=== FoodOTG Database Backup ==="
echo "Timestamp: $TIMESTAMP"
echo "Backup Directory: $DB_BACKUP_DIR"
echo ""

# Create backup directories if they don't exist
mkdir -p "$DB_BACKUP_DIR/timestamped/$TIMESTAMP"
mkdir -p "$DB_BACKUP_DIR/latest"
mkdir -p "$DB_BACKUP_DIR/pre-merge"
mkdir -p "$DB_BACKUP_DIR/pre-restore"

# Copy current live DB files to pre-merge backup (rollback point)
echo "Creating pre-merge backup..."
for db in "${DB_FILES[@]}"; do
    if [ -f "$db" ]; then
        # WAL-safe backup using sqlite3 .backup
        sqlite3 "$db" ".backup '${DB_BACKUP_DIR}/pre-merge/${db}'" 2>/dev/null || cp -f "$db" "${DB_BACKUP_DIR}/pre-merge/${db}"
        # Also copy WAL and SHM files if they exist
        for ext in "-wal" "-shm"; do
            if [ -f "${db}${ext}" ]; then
                cp -f "${db}${ext}" "${DB_BACKUP_DIR}/pre-merge/${db}${ext}" 2>/dev/null || true
            fi
        done
        echo "  Backup: $db"
    fi
done

# Create timestamped snapshot
echo ""
echo "Creating timestamped snapshot..."
for db in "${DB_FILES[@]}"; do
    if [ -f "$db" ]; then
        cp -f "$db" "${DB_BACKUP_DIR}/timestamped/$TIMESTAMP/${db}" 2>/dev/null || true
        # Copy WAL/SHM if they exist
        for ext in "-wal" "-shm"; do
            if [ -f "${db}${ext}" ]; then
                cp -f "${db}${ext}" "${DB_BACKUP_DIR}/timestamped/$TIMESTAMP/${db}${ext}" 2>/dev/null || true
            fi
        done
    fi
done

# Update latest working copy
echo "Updating latest working copy..."
for db in "${DB_FILES[@]}"; do
    if [ -f "$db" ]; then
        cp -f "$db" "${DB_BACKUP_DIR}/latest/${db}" 2>/dev/null || true
        # Copy WAL/SHM if they exist
        for ext in "-wal" "-shm"; do
            if [ -f "${db}${ext}" ]; then
                cp -f "${db}${ext}" "${DB_BACKUP_DIR}/latest/${db}${ext}" 2>/dev/null || true
            fi
        done
    fi
done

# Verify backups
echo ""
echo "=== Verification ==="
echo "Pre-merge backup:"
ls -la "${DB_BACKUP_DIR}/pre-merge/" 2>/dev/null || echo "  (no files)"
echo ""
echo "Timestamped snapshot:"
ls -la "${DB_BACKUP_DIR}/timestamped/$TIMESTAMP/" 2>/dev/null || echo "  (no files)"
echo ""
echo "Latest working copy:"
ls -la "${DB_BACKUP_DIR}/latest/" 2>/dev/null || echo "  (no files)"

echo ""
echo "Backup completed successfully!"
echo ""
echo "Next steps:"
echo "1. Review any data changes made since last backup"
echo "2. Run merge-live-changes.sh if needed"
echo "3. After deploy, run restore-db.sh"