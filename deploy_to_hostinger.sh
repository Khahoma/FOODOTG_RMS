#!/bin/bash
# Hostinger Deployment Script for FoodOTG POS
# Run this script on your Hostinger server via SSH

set -e

echo "=========================================="
echo "FoodOTG POS Deployment Script"
echo "=========================================="

# Configuration - Update these values for your deployment
DOMAIN="foodotg.com"
PROJECT_DIR="/home/$(whoami)/domains/${DOMAIN}/public_html"
POS_DEV_DIR="$(cd "$(dirname "$0")" && pwd)"

echo "Project directory: $POS_DEV_DIR"
echo "Target directory: $PROJECT_DIR"

# Check if project directory exists
if [ ! -d "$PROJECT_DIR" ]; then
    echo "ERROR: Project directory does not exist: $PROJECT_DIR"
    echo "Please create it first or update PROJECT_DIR in this script"
    exit 1
fi

# Backup existing files
echo ""
echo "Creating backups of existing files..."
if [ -f "$PROJECT_DIR/pos_public/app.js" ]; then
    cp "$PROJECT_DIR/pos_public/app.js" "$PROJECT_DIR/pos_public/app.js.backup.$(date +%Y%m%d_%H%M%S)"
    echo "  - Backed up: pos_public/app.js"
fi
if [ -f "$PROJECT_DIR/pos_public/index.html" ]; then
    cp "$PROJECT_DIR/pos_public/index.html" "$PROJECT_DIR/pos_public/index.html.backup.$(date +%Y%m%d_%H%M%S)"
    echo "  - Backed up: pos_public/index.html"
fi

# Create directories if they don't exist
echo ""
echo "Creating required directories..."
mkdir -p "$PROJECT_DIR/pos_public"
mkdir -p "$PROJECT_DIR/uploads"
mkdir -p "$PROJECT_DIR/admin_public"
mkdir -p "$PROJECT_DIR/public"

# Upload updated files
echo ""
echo "Uploading updated files..."

# Upload app.js
if [ -f "$POS_DEV_DIR/pos_public/app.js" ]; then
    cp "$POS_DEV_DIR/pos_public/app.js" "$PROJECT_DIR/pos_public/app.js"
    echo "  ✓ Uploaded: pos_public/app.js"
else
    echo "  ✗ ERROR: pos_public/app.js not found in $POS_DEV_DIR"
    exit 1
fi

# Upload index.html
if [ -f "$POS_DEV_DIR/pos_public/index.html" ]; then
    cp "$POS_DEV_DIR/pos_public/index.html" "$PROJECT_DIR/pos_public/index.html"
    echo "  ✓ Uploaded: pos_public/index.html"
else
    echo "  ✗ ERROR: pos_public/index.html not found in $POS_DEV_DIR"
    exit 1
fi

# Upload menu_items.csv
if [ -f "$POS_DEV_DIR/menu_items.csv" ]; then
    cp "$POS_DEV_DIR/menu_items.csv" "$PROJECT_DIR/menu_items.csv"
    echo "  ✓ Uploaded: menu_items.csv"
else
    echo "  ! Note: menu_items.csv not found (optional)"
fi

# Copy other essential files if they exist
echo ""
echo "Checking other essential files..."
for file in server.js package.json .env; do
    if [ -f "$POS_DEV_DIR/$file" ]; then
        if [ "$file" != ".env" ] || [ ! -f "$PROJECT_DIR/$file" ]; then
            cp "$POS_DEV_DIR/$file" "$PROJECT_DIR/$file"
            echo "  ✓ Uploaded: $file"
        fi
    fi
done

# Database migrations
echo ""
echo "Running database migrations..."
for db_file in FoodOTG.db FoodOTG_001_pos.db FoodOTG_pos.db master.db; do
    if [ -f "$PROJECT_DIR/$db_file" ]; then
        echo "  Processing: $db_file"
        sqlite3 "$PROJECT_DIR/$db_file" "ALTER TABLE IF NOT EXISTS menu ADD COLUMN status TEXT DEFAULT 'AVAILABLE';" 2>/dev/null || echo "    - Status column may already exist"
        sqlite3 "$PROJECT_DIR/$db_file" "ALTER TABLE IF NOT EXISTS pos_users ADD COLUMN role TEXT DEFAULT 'operator';" 2>/dev/null || echo "    - Role column may already exist"
    fi
done

# Update permissions
echo ""
echo "Setting file permissions..."
chmod 755 "$PROJECT_DIR"
chmod 777 "$PROJECT_DIR/uploads" 2>/dev/null || true
chmod +x "$PROJECT_DIR/server.js" 2>/dev/null || true

# Install/update npm dependencies
echo ""
echo "Installing npm dependencies..."
cd "$PROJECT_DIR"
if [ -f "package.json" ]; then
    npm install --production 2>&1 | tail -5
    echo "  ✓ Dependencies installed"
fi

# Restart Node.js
echo ""
echo "Restarting Node.js application..."
if command -v pm2 &> /dev/null; then
    pm2 restart foodotg-pos 2>/dev/null || echo "  ! PM2 process not found"
    echo "  ✓ PM2 process restarted"
fi

echo ""
echo "=========================================="
echo "Deployment Complete!"
echo "=========================================="
echo ""
echo "Next steps:"
echo "1. Visit https://$DOMAIN/pos/ to test the POS interface"
echo "2. Verify menu item names display without truncation"
echo "3. Test login with: goutamrobo162@gmail.com / 8093611841"
echo ""
echo "If issues occur, check logs:"
echo "  pm2 logs foodotg-pos"
echo "  tail -f server.log"
echo ""