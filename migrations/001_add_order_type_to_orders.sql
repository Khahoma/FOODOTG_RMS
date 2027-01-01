-- migrations/001_add_order_type_to_orders.sql
-- Run on each restaurant POS database (e.g., FoodOTG_pos.db, FoodOTG_001_pos.db)

ALTER TABLE orders ADD COLUMN IF NOT EXISTS order_type TEXT DEFAULT 'dine_in' CHECK (order_type IN ('dine_in', 'walk_in', 'online'));
ALTER TABLE orders ADD COLUMN IF NOT EXISTS customer_name TEXT;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS payment_method TEXT;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS billed_by TEXT;
CREATE INDEX IF NOT EXISTS idx_orders_type_created ON orders(order_type, created_at DESC);