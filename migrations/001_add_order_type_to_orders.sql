-- migrations/001_add_order_type_to_orders.sql
-- Run on each restaurant POS database (e.g., FoodOTG_pos.db, FoodOTG_001_pos.db)
-- SQLite doesn't support IF NOT EXISTS in ALTER TABLE ADD COLUMN
-- Using PRAGMA table_info to check column existence

-- Add order_type column
-- (Note: This will fail silently if column already exists due to PRAGMA check in server.js)
-- Run via: db.exec() from server.js which handles column existence checks

-- The actual column additions are handled by server.js using PRAGMA table_info
-- This file is kept for documentation purposes
-- server.js adds these columns idempotently:
-- ALTER TABLE orders ADD COLUMN order_type TEXT DEFAULT 'dine_in';
-- ALTER TABLE orders ADD COLUMN customer_name TEXT;
-- ALTER TABLE orders ADD COLUMN payment_method TEXT;
-- ALTER TABLE orders ADD COLUMN billed_by TEXT;
-- CREATE INDEX IF NOT EXISTS idx_orders_type_created ON orders(order_type, created_at DESC);