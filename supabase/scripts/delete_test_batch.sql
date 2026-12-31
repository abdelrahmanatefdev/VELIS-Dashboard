-- One-time cleanup for the stock batch named exactly "test".
-- Run in the Supabase SQL Editor. The block aborts unless exactly one batch matches.
-- Related orders and financial history are removed. Active FIFO allocations from
-- those orders are restored first so other batches retain correct inventory.

DO $delete_test_batch$
DECLARE
    v_batch_id UUID;
    v_product_id UUID;
    v_match_count INTEGER;
    v_layer_ids UUID[] := ARRAY[]::UUID[];
    v_order_ids UUID[] := ARRAY[]::UUID[];
    v_related_order_ids UUID[] := ARRAY[]::UUID[];
    v_shipment_ids UUID[] := ARRAY[]::UUID[];
    v_order_item_ids UUID[] := ARRAY[]::UUID[];
    v_exchange_item_ids UUID[] := ARRAY[]::UUID[];
    v_tracking_numbers TEXT[] := ARRAY[]::TEXT[];
BEGIN
    SELECT COUNT(*)
    INTO v_match_count
    FROM public.stock_batches
    WHERE LOWER(BTRIM(batch_number)) = 'test';

    IF v_match_count = 0 THEN
        RAISE EXCEPTION 'No stock batch named test was found';
    ELSIF v_match_count > 1 THEN
        RAISE EXCEPTION 'Found % stock batches named test. Use the exact UUID to avoid deleting the wrong batch', v_match_count;
    END IF;

    SELECT b.id, b.product_id INTO v_batch_id, v_product_id
    FROM public.stock_batches b
    WHERE LOWER(BTRIM(b.batch_number)) = 'test';

    PERFORM 1 FROM public.stock_batches WHERE id = v_batch_id FOR UPDATE;

    SELECT COALESCE(ARRAY_AGG(sl.id), ARRAY[]::UUID[])
    INTO v_layer_ids
    FROM public.stock_layers sl
    JOIN public.stock_batch_items sbi ON sbi.id = sl.stock_batch_item_id
    WHERE sbi.stock_batch_id = v_batch_id;

    SELECT COALESCE(ARRAY_AGG(DISTINCT oi.order_id), ARRAY[]::UUID[])
    INTO v_order_ids
    FROM public.order_items oi
    WHERE oi.stock_batch_id = v_batch_id
       OR EXISTS (
            SELECT 1 FROM public.order_item_stock_allocations a
            WHERE a.order_item_id = oi.id AND a.stock_layer_id = ANY(v_layer_ids)
       );

    SELECT COALESCE(ARRAY_AGG(DISTINCT bs.id), ARRAY[]::UUID[])
    INTO v_shipment_ids
    FROM public.bosta_shipments bs
    WHERE bs.order_id = ANY(v_order_ids)
       OR EXISTS (
            SELECT 1
            FROM public.bosta_exchange_items bei
            WHERE bei.bosta_shipment_id = bs.id
              AND (
                  bei.return_stock_layer_id = ANY(v_layer_ids)
                  OR EXISTS (
                      SELECT 1 FROM public.bosta_exchange_stock_allocations ea
                      WHERE ea.exchange_item_id = bei.id AND ea.stock_layer_id = ANY(v_layer_ids)
                  )
              )
       );

    SELECT COALESCE(ARRAY_AGG(DISTINCT bs.order_id) FILTER (WHERE bs.order_id IS NOT NULL), ARRAY[]::UUID[])
    INTO v_related_order_ids
    FROM public.bosta_shipments bs
    WHERE bs.id = ANY(v_shipment_ids)
       OR bs.order_id = ANY(v_order_ids);
    v_order_ids := v_order_ids || v_related_order_ids;

    SELECT COALESCE(ARRAY_AGG(DISTINCT bs.id), ARRAY[]::UUID[])
    INTO v_shipment_ids
    FROM public.bosta_shipments bs
    WHERE bs.id = ANY(v_shipment_ids) OR bs.order_id = ANY(v_order_ids);

    SELECT COALESCE(ARRAY_AGG(oi.id), ARRAY[]::UUID[])
    INTO v_order_item_ids
    FROM public.order_items oi
    WHERE oi.order_id = ANY(v_order_ids);

    SELECT COALESCE(ARRAY_AGG(DISTINCT bei.id), ARRAY[]::UUID[])
    INTO v_exchange_item_ids
    FROM public.bosta_exchange_items bei
    WHERE bei.bosta_shipment_id = ANY(v_shipment_ids)
       OR bei.return_stock_layer_id = ANY(v_layer_ids)
       OR EXISTS (
            SELECT 1 FROM public.bosta_exchange_stock_allocations ea
            WHERE ea.exchange_item_id = bei.id AND ea.stock_layer_id = ANY(v_layer_ids)
       );

    IF EXISTS (
        SELECT 1 FROM public.order_items oi
        WHERE oi.id = ANY(v_order_item_ids)
          AND (oi.return_disposition IS NOT NULL OR oi.item_status <> 'active')
    ) OR EXISTS (
        SELECT 1 FROM public.bosta_exchange_items bei
        WHERE bei.id = ANY(v_exchange_item_ids) AND bei.returned_at IS NOT NULL
    ) THEN
        RAISE EXCEPTION 'Related returned or exchanged items exist. Cleanup stopped to avoid changing inventory incorrectly.';
    END IF;

    -- Restore stock consumed by the orders that will be deleted, including
    -- allocations from other batches that shared those orders.
    WITH restored AS (
        SELECT a.stock_layer_id, SUM(a.quantity)::INTEGER AS quantity
        FROM public.order_item_stock_allocations a
        WHERE a.order_item_id = ANY(v_order_item_ids)
        GROUP BY a.stock_layer_id
    )
    UPDATE public.stock_layers sl
    SET remaining_quantity = sl.remaining_quantity + restored.quantity
    FROM restored
    WHERE sl.id = restored.stock_layer_id;

    WITH restored AS (
        SELECT sl.product_variant_id, SUM(a.quantity)::INTEGER AS quantity
        FROM public.order_item_stock_allocations a
        JOIN public.stock_layers sl ON sl.id = a.stock_layer_id
        WHERE a.order_item_id = ANY(v_order_item_ids)
        GROUP BY sl.product_variant_id
    )
    UPDATE public.inventory_balances ib
    SET on_hand_quantity = ib.on_hand_quantity + restored.quantity
    FROM restored
    WHERE ib.product_variant_id = restored.product_variant_id;

    WITH restored AS (
        SELECT ea.stock_layer_id, COUNT(*)::INTEGER AS quantity
        FROM public.bosta_exchange_stock_allocations ea
        WHERE ea.exchange_item_id = ANY(v_exchange_item_ids)
        GROUP BY ea.stock_layer_id
    )
    UPDATE public.stock_layers sl
    SET remaining_quantity = sl.remaining_quantity + restored.quantity
    FROM restored
    WHERE sl.id = restored.stock_layer_id;

    WITH restored AS (
        SELECT sl.product_variant_id, COUNT(*)::INTEGER AS quantity
        FROM public.bosta_exchange_stock_allocations ea
        JOIN public.stock_layers sl ON sl.id = ea.stock_layer_id
        WHERE ea.exchange_item_id = ANY(v_exchange_item_ids)
        GROUP BY sl.product_variant_id
    )
    UPDATE public.inventory_balances ib
    SET on_hand_quantity = ib.on_hand_quantity + restored.quantity
    FROM restored
    WHERE ib.product_variant_id = restored.product_variant_id;

    SELECT COALESCE(ARRAY_AGG(bs.tracking_number), ARRAY[]::TEXT[])
    INTO v_tracking_numbers
    FROM public.bosta_shipments bs
    WHERE bs.id = ANY(v_shipment_ids);

    DELETE FROM public.bosta_webhook_logs WHERE tracking_number = ANY(v_tracking_numbers);
    DELETE FROM public.financial_movements
    WHERE stock_batch_id = v_batch_id
       OR order_transaction_id IN (
            SELECT ot.id FROM public.order_transactions ot
            WHERE ot.order_id = ANY(v_order_ids) OR ot.bosta_shipment_id = ANY(v_shipment_ids)
       )
       OR business_expense_id IN (
            SELECT be.id FROM public.business_expenses be
            WHERE be.order_transaction_id IN (
                SELECT ot.id FROM public.order_transactions ot
                WHERE ot.order_id = ANY(v_order_ids) OR ot.bosta_shipment_id = ANY(v_shipment_ids)
            )
       );

    DELETE FROM public.business_expenses
    WHERE order_transaction_id IN (
        SELECT ot.id FROM public.order_transactions ot
        WHERE ot.order_id = ANY(v_order_ids) OR ot.bosta_shipment_id = ANY(v_shipment_ids)
    );
    DELETE FROM public.order_transactions
    WHERE order_id = ANY(v_order_ids) OR bosta_shipment_id = ANY(v_shipment_ids);
    DELETE FROM public.bosta_shipments WHERE id = ANY(v_shipment_ids);

    DELETE FROM public.inventory_movements
    WHERE stock_layer_id = ANY(v_layer_ids)
       OR (reference_type = 'OrderItem' AND reference_id = ANY(v_order_item_ids))
       OR (reference_type = 'BostaExchange' AND reference_id = ANY(v_exchange_item_ids));
    DELETE FROM public.bosta_exchange_items WHERE id = ANY(v_exchange_item_ids);
    DELETE FROM public.shopify_orders WHERE id = ANY(v_order_ids);

    -- Remove the target batch's remaining physical stock from aggregate balances.
    WITH removed AS (
        SELECT sl.product_variant_id,
               SUM(sl.remaining_quantity)::INTEGER AS on_hand,
               SUM(sl.damaged_quantity)::INTEGER AS damaged,
               SUM(sl.under_repair_quantity)::INTEGER AS under_repair
        FROM public.stock_layers sl
        WHERE sl.id = ANY(v_layer_ids)
        GROUP BY sl.product_variant_id
    )
    UPDATE public.inventory_balances ib
    SET on_hand_quantity = ib.on_hand_quantity - removed.on_hand,
        damaged_quantity = ib.damaged_quantity - removed.damaged,
        under_repair_quantity = ib.under_repair_quantity - removed.under_repair
    FROM removed
    WHERE ib.product_variant_id = removed.product_variant_id;

    UPDATE public.stock_batches SET status = 'Draft' WHERE id = v_batch_id;
    DELETE FROM public.stock_batch_cost_history WHERE stock_batch_id = v_batch_id;
    DELETE FROM public.stock_batch_costs WHERE stock_batch_id = v_batch_id;
    DELETE FROM public.stock_batch_expenses WHERE stock_batch_id = v_batch_id;
    DELETE FROM public.stock_layers WHERE id = ANY(v_layer_ids);
    DELETE FROM public.stock_batch_items WHERE stock_batch_id = v_batch_id;
    DELETE FROM public.financial_movements WHERE stock_batch_id = v_batch_id;
    DELETE FROM public.stock_batches WHERE id = v_batch_id;

    RAISE NOTICE 'Deleted test batch %, product %, and its linked records.', v_batch_id, v_product_id;
END;
$delete_test_batch$;
