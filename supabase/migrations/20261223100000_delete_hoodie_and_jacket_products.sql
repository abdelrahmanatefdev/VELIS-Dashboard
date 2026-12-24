-- Remove the Hoodie and Jacket products and their dependent business history.
-- This migration targets exact product names and deletes complete orders that
-- contain either product, including their linked shipment and finance records.
BEGIN;

DO $$
DECLARE
    v_product_ids UUID[];
    v_variant_ids UUID[];
    v_batch_ids UUID[];
    v_batch_item_ids UUID[];
    v_layer_ids UUID[];
    v_item_ids UUID[];
    v_order_ids UUID[];
    v_shipment_ids UUID[];
    v_transaction_ids UUID[];
    v_expense_ids UUID[];
    v_exchange_item_ids UUID[];
BEGIN
    SELECT COALESCE(array_agg(id), ARRAY[]::UUID[])
    INTO v_product_ids
    FROM public.products
    WHERE name IN ('Hoodie', 'Jacket');

    IF cardinality(v_product_ids) = 0 THEN
        RAISE NOTICE 'No products named Hoodie or Jacket were found.';
        RETURN;
    END IF;

    SELECT COALESCE(array_agg(id), ARRAY[]::UUID[])
    INTO v_variant_ids
    FROM public.product_variants
    WHERE product_id = ANY(v_product_ids);

    SELECT COALESCE(array_agg(id), ARRAY[]::UUID[])
    INTO v_batch_ids
    FROM public.stock_batches
    WHERE product_id = ANY(v_product_ids);

    SELECT COALESCE(array_agg(id), ARRAY[]::UUID[])
    INTO v_batch_item_ids
    FROM public.stock_batch_items
    WHERE stock_batch_id = ANY(v_batch_ids)
       OR product_id = ANY(v_product_ids)
       OR product_variant_id = ANY(v_variant_ids);

    SELECT COALESCE(array_agg(id), ARRAY[]::UUID[])
    INTO v_layer_ids
    FROM public.stock_layers
    WHERE stock_batch_item_id = ANY(v_batch_item_ids)
       OR product_variant_id = ANY(v_variant_ids);

    SELECT COALESCE(array_agg(id), ARRAY[]::UUID[])
    INTO v_item_ids
    FROM public.order_items
    WHERE variant_id = ANY(v_variant_ids);

    SELECT COALESCE(array_agg(DISTINCT order_id), ARRAY[]::UUID[])
    INTO v_order_ids
    FROM public.order_items
    WHERE id = ANY(v_item_ids);

    -- Capture every line in those orders so their dependent allocations and
    -- inventory references are removed before the full order is deleted.
    SELECT COALESCE(array_agg(id), ARRAY[]::UUID[])
    INTO v_item_ids
    FROM public.order_items
    WHERE order_id = ANY(v_order_ids);

    SELECT COALESCE(array_agg(id), ARRAY[]::UUID[])
    INTO v_shipment_ids
    FROM public.bosta_shipments
    WHERE order_id = ANY(v_order_ids);

    SELECT COALESCE(array_agg(id), ARRAY[]::UUID[])
    INTO v_transaction_ids
    FROM public.order_transactions
    WHERE order_id = ANY(v_order_ids)
       OR bosta_shipment_id = ANY(v_shipment_ids);

    SELECT COALESCE(array_agg(id), ARRAY[]::UUID[])
    INTO v_expense_ids
    FROM public.business_expenses
    WHERE order_transaction_id = ANY(v_transaction_ids);

    SELECT COALESCE(array_agg(id), ARRAY[]::UUID[])
    INTO v_exchange_item_ids
    FROM public.bosta_exchange_items
    WHERE bosta_shipment_id = ANY(v_shipment_ids)
       OR outgoing_variant_id = ANY(v_variant_ids)
       OR return_stock_layer_id = ANY(v_layer_ids);

    DELETE FROM public.financial_movements
    WHERE business_expense_id = ANY(v_expense_ids)
       OR order_transaction_id = ANY(v_transaction_ids)
       OR stock_batch_id = ANY(v_batch_ids);

    DELETE FROM public.business_expenses
    WHERE id = ANY(v_expense_ids);

    DELETE FROM public.bosta_exchange_stock_allocations
    WHERE exchange_item_id = ANY(v_exchange_item_ids)
       OR stock_layer_id = ANY(v_layer_ids);

    DELETE FROM public.bosta_exchange_items
    WHERE id = ANY(v_exchange_item_ids);

    DELETE FROM public.inventory_movements
    WHERE product_variant_id = ANY(v_variant_ids)
       OR stock_layer_id = ANY(v_layer_ids)
       OR reference_id = ANY(v_item_ids);

    DELETE FROM public.order_item_stock_allocations
    WHERE order_item_id = ANY(v_item_ids)
       OR stock_layer_id = ANY(v_layer_ids);

    DELETE FROM public.order_transactions
    WHERE id = ANY(v_transaction_ids);

    DELETE FROM public.bosta_webhook_logs
    WHERE bosta_order_id IN (
        SELECT bosta_order_id FROM public.bosta_shipments WHERE id = ANY(v_shipment_ids)
    )
       OR tracking_number IN (
        SELECT tracking_number FROM public.bosta_shipments WHERE id = ANY(v_shipment_ids)
    );

    DELETE FROM public.bosta_shipments
    WHERE id = ANY(v_shipment_ids);

    -- Remove complete orders containing a Hoodie or Jacket item. This also
    -- removes the other items in those orders because their order history is
    -- being deleted as part of the user's requested scope.
    DELETE FROM public.shopify_orders
    WHERE id = ANY(v_order_ids);

    DELETE FROM public.inventory_balances
    WHERE product_variant_id = ANY(v_variant_ids);

    DELETE FROM public.stock_batch_cost_history
    WHERE stock_batch_id = ANY(v_batch_ids);

    DELETE FROM public.stock_batch_costs
    WHERE stock_batch_id = ANY(v_batch_ids);

    DELETE FROM public.stock_batch_expenses
    WHERE stock_batch_id = ANY(v_batch_ids);

    DELETE FROM public.stock_layers
    WHERE id = ANY(v_layer_ids);

    -- The normal guard prevents edits to confirmed batch quantities. This
    -- one-time product cleanup is explicitly authorized, so bypass that guard
    -- only inside this transaction, then restore it immediately.
    DROP TRIGGER IF EXISTS trg_guard_stock_batch_items ON public.stock_batch_items;

    DELETE FROM public.stock_batch_items
    WHERE id = ANY(v_batch_item_ids);

    CREATE TRIGGER trg_guard_stock_batch_items
    BEFORE INSERT OR UPDATE OR DELETE ON public.stock_batch_items
    FOR EACH ROW
    EXECUTE FUNCTION public.guard_stock_batch_items_modification();

    DELETE FROM public.stock_batches
    WHERE id = ANY(v_batch_ids);

    DELETE FROM public.product_variants
    WHERE id = ANY(v_variant_ids);

    DELETE FROM public.product_sizes
    WHERE product_id = ANY(v_product_ids);

    DELETE FROM public.product_colors
    WHERE product_id = ANY(v_product_ids);

    DELETE FROM public.products
    WHERE id = ANY(v_product_ids);
END;
$$;

COMMIT;
