
-- =========================================================
-- MIGRATION 004: MANAGER-ONLY DATABASE ACCESS
-- =========================================================

-- 1. Remove all existing policies from the 13 tables.
-- This prevents old permissive policies from overriding
-- the new manager-only restrictions.

DO $$
DECLARE
    table_name TEXT;
    policy_record RECORD;
BEGIN
    FOREACH table_name IN ARRAY ARRAY[
        'products',
        'product_sizes',
        'product_colors',
        'product_variants',
        'stock_batches',
        'stock_batch_items',
        'stock_batch_costs',
        'stock_batch_expenses',
        'stock_batch_cost_history',
        'stock_layers',
        'inventory_balances',
        'inventory_movements',
        'order_item_stock_allocations'
    ]
    LOOP
        FOR policy_record IN
            SELECT policyname
            FROM pg_policies
            WHERE schemaname = 'public'
              AND tablename = table_name
        LOOP
            EXECUTE format(
                'DROP POLICY IF EXISTS %I ON public.%I',
                policy_record.policyname,
                table_name
            );
        END LOOP;
    END LOOP;
END;
$$;

-- 2. Create manager-only policies.

DO $$
DECLARE
    table_name TEXT;
BEGIN
    FOREACH table_name IN ARRAY ARRAY[
        'products',
        'product_sizes',
        'product_colors',
        'product_variants',
        'stock_batches',
        'stock_batch_items',
        'stock_batch_costs',
        'stock_batch_expenses',
        'stock_batch_cost_history',
        'stock_layers',
        'inventory_balances',
        'inventory_movements',
        'order_item_stock_allocations'
    ]
    LOOP
        EXECUTE format(
            'CREATE POLICY manager_full_access
             ON public.%I
             FOR ALL
             TO authenticated
             USING (
                (SELECT auth.jwt() -> ''app_metadata'' ->> ''role'')
                = ''manager''
             )
             WITH CHECK (
                (SELECT auth.jwt() -> ''app_metadata'' ->> ''role'')
                = ''manager''
             )',
            table_name
        );
    END LOOP;
END;
$$;

-- 3. Ensure the inventory view respects underlying RLS.

ALTER VIEW public.inventory_available_stock
SET (security_invoker = true);

-- =========================================================
-- END OF MIGRATION 004
-- =========================================================
