-- The Bosta webhook uses the Supabase service-role client. RLS bypass does not
-- replace SQL table privileges, so grant the server role access to the tables
-- touched by order hydration, inventory deduction, and automatic ledger triggers.
GRANT USAGE ON SCHEMA public TO service_role;

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE
    public.shopify_orders,
    public.order_items,
    public.bosta_shipments,
    public.order_transactions,
    public.bosta_webhook_logs,
    public.stock_layers,
    public.inventory_balances,
    public.inventory_movements,
    public.order_item_stock_allocations,
    public.bosta_exchange_items,
    public.bosta_exchange_stock_allocations,
    public.financial_accounts,
    public.financial_categories,
    public.financial_movements
TO service_role;

GRANT SELECT ON TABLE
    public.products,
    public.product_variants
TO service_role;

GRANT EXECUTE ON FUNCTION public.deduct_order_item_fifo(UUID) TO service_role;
GRANT EXECUTE ON FUNCTION public.sync_bosta_exchange_items(UUID, INTEGER) TO service_role;
