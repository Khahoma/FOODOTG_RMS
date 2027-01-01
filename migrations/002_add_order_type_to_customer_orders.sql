-- migrations/002_add_order_type_to_customer_orders.sql
-- Run on master database (master.db)

ALTER TABLE customer_orders ADD COLUMN IF NOT EXISTS order_type TEXT DEFAULT 'online' CHECK (order_type IN ('online'));
ALTER TABLE customer_orders ADD COLUMN IF NOT EXISTS payment_method TEXT;
ALTER TABLE customer_orders ADD COLUMN IF NOT EXISTS billed_by TEXT;
CREATE INDEX IF NOT EXISTS idx_customer_orders_type_created ON customer_orders(order_type, created_at DESC);