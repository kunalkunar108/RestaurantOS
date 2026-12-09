-- Add indexes for foreign-key columns to reduce join and referential-action scans.
-- These indexes do not change row access or RLS behavior.

CREATE INDEX IF NOT EXISTS idx_dining_tables_branch_tenant_fk ON public.dining_tables (branch_id, tenant_id);
CREATE INDEX IF NOT EXISTS idx_dining_tables_tenant_fk ON public.dining_tables (tenant_id);
CREATE INDEX IF NOT EXISTS idx_expenses_created_by_fk ON public.expenses (created_by);
CREATE INDEX IF NOT EXISTS idx_inventory_items_branch_tenant_fk ON public.inventory_items (branch_id, tenant_id);
CREATE INDEX IF NOT EXISTS idx_inventory_items_tenant_fk ON public.inventory_items (tenant_id);
CREATE INDEX IF NOT EXISTS idx_menu_categories_branch_tenant_fk ON public.menu_categories (branch_id, tenant_id);
CREATE INDEX IF NOT EXISTS idx_menu_categories_tenant_fk ON public.menu_categories (tenant_id);
CREATE INDEX IF NOT EXISTS idx_menu_item_recipes_branch_tenant_fk ON public.menu_item_recipes (branch_id, tenant_id);
CREATE INDEX IF NOT EXISTS idx_menu_item_recipes_inventory_tenant_fk ON public.menu_item_recipes (inventory_item_id, tenant_id);
CREATE INDEX IF NOT EXISTS idx_menu_item_recipes_menu_item_tenant_fk ON public.menu_item_recipes (menu_item_id, tenant_id);
CREATE INDEX IF NOT EXISTS idx_menu_items_branch_tenant_fk ON public.menu_items (branch_id, tenant_id);
CREATE INDEX IF NOT EXISTS idx_menu_items_category_tenant_fk ON public.menu_items (category_id, tenant_id);
CREATE INDEX IF NOT EXISTS idx_menu_items_tenant_fk ON public.menu_items (tenant_id);
CREATE INDEX IF NOT EXISTS idx_order_inventory_consumption_inventory_fk ON public.order_inventory_consumption (inventory_item_id);
CREATE INDEX IF NOT EXISTS idx_order_inventory_consumption_order_fk ON public.order_inventory_consumption (order_id);
CREATE INDEX IF NOT EXISTS idx_order_items_menu_item_tenant_fk ON public.order_items (menu_item_id, tenant_id);
CREATE INDEX IF NOT EXISTS idx_order_items_order_tenant_fk ON public.order_items (order_id, tenant_id);
CREATE INDEX IF NOT EXISTS idx_order_items_tenant_fk ON public.order_items (tenant_id);
CREATE INDEX IF NOT EXISTS idx_orders_branch_tenant_fk ON public.orders (branch_id, tenant_id);
CREATE INDEX IF NOT EXISTS idx_orders_created_by_fk ON public.orders (created_by);
CREATE INDEX IF NOT EXISTS idx_orders_table_tenant_fk ON public.orders (table_id, tenant_id);
CREATE INDEX IF NOT EXISTS idx_payments_order_tenant_fk ON public.payments (order_id, tenant_id);
CREATE INDEX IF NOT EXISTS idx_payments_recorded_by_fk ON public.payments (recorded_by);
CREATE INDEX IF NOT EXISTS idx_reservations_branch_tenant_fk ON public.reservations (branch_id, tenant_id);
CREATE INDEX IF NOT EXISTS idx_reservations_table_tenant_fk ON public.reservations (table_id, tenant_id);
CREATE INDEX IF NOT EXISTS idx_stock_movements_created_by_fk ON public.stock_movements (created_by);
CREATE INDEX IF NOT EXISTS idx_stock_movements_inventory_tenant_fk ON public.stock_movements (inventory_item_id, tenant_id);
CREATE INDEX IF NOT EXISTS idx_stock_movements_tenant_fk ON public.stock_movements (tenant_id);
CREATE INDEX IF NOT EXISTS idx_tenants_created_by_fk ON public.tenants (created_by);
