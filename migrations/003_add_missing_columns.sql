-- migrations/003_add_missing_columns.sql
-- Run on each restaurant POS database (per-restaurant DB, e.g., FoodOTG_pos.db)
-- Idempotent: IF NOT EXISTS prevents errors on re-deployment

ALTER TABLE orders ADD COLUMN IF NOT EXISTS order_type TEXT DEFAULT 'dine_in' CHECK (order_type IN ('dine_in', 'walk_in', 'online'));
ALTER TABLE orders ADD COLUMN IF NOT EXISTS customer_name TEXT;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS payment_method TEXT;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS billed_by TEXT;
CREATE INDEX IF NOT EXISTS idx_orders_type_created ON orders(order_type, created_at DESC);

-- Run on master database (customer_orders)
ALTER TABLE customer_orders ADD COLUMN IF NOT EXISTS order_type TEXT DEFAULT 'online' CHECK (order_type IN ('online'));
ALTER TABLE customer_orders ADD COLUMN IF NOT EXISTS payment_method TEXT;
ALTER TABLE customer_orders ADD COLUMN IF NOT EXISTS billed_by TEXT;
CREATE INDEX IF NOT EXISTS idx_customer_orders_type_created ON customer_orders(order_type, created_at DESC);