-- Remove the two selected Canvas Jacket batches and their dependent history.
-- This also removes complete orders that consumed stock from either batch.
BEGIN;

DO $$
DECLARE
    v_product_id UUID := '8be719e8-1b36-410a-a6c5-3e3b8840cf1f';
    v_batch_ids UUID[];
    v_batch_item_ids UUID[];
    v_layer_ids UUID[];
    v_order_item_ids UUID[];
    v_order_ids UUID[];
    v_shipment_ids UUID[];
    v_transaction_ids UUID[];
    v_expense_ids UUID[];
    v_exchange_item_ids UUID[];
BEGIN
    SELECT COALESCE(array_agg(id), ARRAY[]::UUID[])
    INTO v_batch_ids
    FROM public.stock_batches
    WHERE product_id = v_product_id
      AND batch_number IN ('Batch_2020', 'Cnvas Batch-001');

    IF cardinality(v_batch_ids) = 0 THEN
        RAISE NOTICE 'Neither selected batch was found for Canvas Jacket.';
        RETURN;
    END IF;

    SELECT COALESCE(array_agg(id), ARRAY[]::UUID[])
    INTO v_batch_item_ids
    FROM public.stock_batch_items
    WHERE stock_batch_id = ANY(v_batch_ids);

    SELECT COALESCE(array_agg(id), ARRAY[]::UUID[])
    INTO v_layer_ids
    FROM public.stock_layers
    WHERE stock_batch_item_id = ANY(v_batch_item_ids);

    SELECT COALESCE(array_agg(DISTINCT oi.id), ARRAY[]::UUID[])
    INTO v_order_item_ids
    FROM public.order_items oi
    LEFT JOIN public.order_item_stock_allocations allocation
      ON allocation.order_item_id = oi.id
    WHERE oi.stock_batch_id = ANY(v_batch_ids)
       OR allocation.stock_layer_id = ANY(v_layer_ids);

    SELECT COALESCE(array_agg(DISTINCT oi.order_id), ARRAY[]::UUID[])
    INTO v_order_ids
    FROM public.order_items oi
    WHERE oi.id = ANY(v_order_item_ids);

    -- Capture all line items for complete orders that used either batch.
    SELECT COALESCE(array_agg(id), ARRAY[]::UUID[])
    INTO v_order_item_ids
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
    WHERE stock_layer_id = ANY(v_layer_ids)
       OR reference_id = ANY(v_order_item_ids);

    DELETE FROM public.order_item_stock_allocations
    WHERE order_item_id = ANY(v_order_item_ids)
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

    DELETE FROM public.shopify_orders
    WHERE id = ANY(v_order_ids);

    -- Keep balances accurate when other batches still supply the same variants.
    UPDATE public.inventory_balances balance
    SET on_hand_quantity = balance.on_hand_quantity - layer_totals.on_hand,
        damaged_quantity = balance.damaged_quantity - layer_totals.damaged,
        under_repair_quantity = balance.under_repair_quantity - layer_totals.under_repair
    FROM (
        SELECT sl.product_variant_id,
               SUM(sl.remaining_quantity)::INTEGER AS on_hand,
               SUM(sl.damaged_quantity)::INTEGER AS damaged,
               SUM(sl.under_repair_quantity)::INTEGER AS under_repair
        FROM public.stock_layers sl
        WHERE sl.id = ANY(v_layer_ids)
        GROUP BY sl.product_variant_id
    ) AS layer_totals
    WHERE balance.product_variant_id = layer_totals.product_variant_id;

    DELETE FROM public.stock_batch_cost_history
    WHERE stock_batch_id = ANY(v_batch_ids);

    DELETE FROM public.stock_batch_costs
    WHERE stock_batch_id = ANY(v_batch_ids);

    DELETE FROM public.stock_batch_expenses
    WHERE stock_batch_id = ANY(v_batch_ids);

    DELETE FROM public.stock_layers
    WHERE id = ANY(v_layer_ids);

    -- Bypass the confirmed-batch guard only for this authorized cleanup.
    DROP TRIGGER IF EXISTS trg_guard_stock_batch_items ON public.stock_batch_items;

    DELETE FROM public.stock_batch_items
    WHERE id = ANY(v_batch_item_ids);

    CREATE TRIGGER trg_guard_stock_batch_items
    BEFORE INSERT OR UPDATE OR DELETE ON public.stock_batch_items
    FOR EACH ROW
    EXECUTE FUNCTION public.guard_stock_batch_items_modification();

    DELETE FROM public.stock_batches
    WHERE id = ANY(v_batch_ids);
END;
$$;

COMMIT;
