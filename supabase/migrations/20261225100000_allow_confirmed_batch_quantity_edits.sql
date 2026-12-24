-- Confirmed batch quantities can be adjusted before any batch stock is sold.
-- The operation updates stock layers, balances and inventory movements atomically.

CREATE OR REPLACE FUNCTION public.guard_stock_batch_items_modification()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
DECLARE
    v_batch_id UUID := COALESCE(NEW.stock_batch_id, OLD.stock_batch_id);
    v_status VARCHAR(30);
BEGIN
    SELECT status INTO v_status
    FROM public.stock_batches
    WHERE id = v_batch_id;

    IF v_status IS NULL THEN
        RAISE EXCEPTION 'Stock batch not found';
    END IF;
    IF v_status = 'Closed' THEN
        RAISE EXCEPTION 'Closed batch quantities cannot be modified';
    END IF;
    IF v_status = 'Confirmed' AND EXISTS (
        SELECT 1
        FROM public.stock_batch_items item
        JOIN public.stock_layers layer ON layer.stock_batch_item_id = item.id
        JOIN public.order_item_stock_allocations allocation ON allocation.stock_layer_id = layer.id
        WHERE item.stock_batch_id = v_batch_id
    ) THEN
        RAISE EXCEPTION 'Batch quantities cannot be modified after stock from the batch has been allocated to an order';
    END IF;

    RETURN COALESCE(NEW, OLD);
END;
$$;

CREATE OR REPLACE FUNCTION public.replace_draft_stock_batch_items(
    p_batch_id UUID,
    p_items JSONB
)
RETURNS UUID
LANGUAGE plpgsql
AS $$
DECLARE
    v_batch public.stock_batches%ROWTYPE;
    v_item RECORD;
    v_existing RECORD;
    v_batch_item_id UUID;
    v_layer public.stock_layers%ROWTYPE;
    v_delta INTEGER;
    v_cost_per_piece NUMERIC(14,4);
BEGIN
    SELECT * INTO v_batch
    FROM public.stock_batches
    WHERE id = p_batch_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Stock batch not found' USING ERRCODE = 'P0002';
    END IF;
    IF v_batch.status NOT IN ('Draft', 'Confirmed') THEN
        RAISE EXCEPTION 'Only Draft or Confirmed batches can have quantities edited';
    END IF;
    IF p_items IS NULL OR jsonb_typeof(p_items) <> 'array' OR jsonb_array_length(p_items) = 0 THEN
        RAISE EXCEPTION 'At least one variant quantity must be provided' USING ERRCODE = '22023';
    END IF;
    IF v_batch.status = 'Confirmed' AND EXISTS (
        SELECT 1
        FROM public.stock_batch_items item
        JOIN public.stock_layers layer ON layer.stock_batch_item_id = item.id
        JOIN public.order_item_stock_allocations allocation ON allocation.stock_layer_id = layer.id
        WHERE item.stock_batch_id = p_batch_id
    ) THEN
        RAISE EXCEPTION 'Batch quantities cannot be modified after stock from the batch has been allocated to an order';
    END IF;

    CREATE TEMP TABLE batch_quantity_edit_rows (
        product_variant_id UUID PRIMARY KEY,
        quantity INTEGER NOT NULL CHECK (quantity > 0)
    ) ON COMMIT DROP;

    INSERT INTO batch_quantity_edit_rows(product_variant_id, quantity)
    SELECT product_variant_id, quantity
    FROM jsonb_to_recordset(p_items) AS input(product_variant_id UUID, quantity INTEGER);

    IF EXISTS (
        SELECT 1
        FROM batch_quantity_edit_rows requested
        LEFT JOIN public.product_variants variant
          ON variant.id = requested.product_variant_id
         AND variant.product_id = v_batch.product_id
        WHERE variant.id IS NULL
    ) THEN
        RAISE EXCEPTION 'Every variant must belong to the batch product';
    END IF;

    IF v_batch.status = 'Draft' THEN
        DELETE FROM public.stock_batch_items WHERE stock_batch_id = p_batch_id;
        INSERT INTO public.stock_batch_items(stock_batch_id, product_id, product_variant_id, quantity)
        SELECT p_batch_id, v_batch.product_id, product_variant_id, quantity
        FROM batch_quantity_edit_rows;
        RETURN p_batch_id;
    END IF;

    -- Remove variants omitted from the new quantities and reverse their
    -- remaining physical quantities from the inventory balance.
    FOR v_existing IN
        SELECT item.id, item.product_variant_id
        FROM public.stock_batch_items item
        LEFT JOIN batch_quantity_edit_rows requested
          ON requested.product_variant_id = item.product_variant_id
        WHERE item.stock_batch_id = p_batch_id AND requested.product_variant_id IS NULL
    LOOP
        SELECT * INTO v_layer
        FROM public.stock_layers
        WHERE stock_batch_item_id = v_existing.id
        FOR UPDATE;

        IF FOUND THEN
            UPDATE public.inventory_balances
            SET on_hand_quantity = on_hand_quantity - v_layer.remaining_quantity,
                damaged_quantity = damaged_quantity - v_layer.damaged_quantity,
                under_repair_quantity = under_repair_quantity - v_layer.under_repair_quantity
            WHERE product_variant_id = v_existing.product_variant_id;
            UPDATE public.inventory_movements SET stock_layer_id = NULL WHERE stock_layer_id = v_layer.id;
            INSERT INTO public.inventory_movements(
                product_variant_id, movement_type, quantity_change, damaged_quantity_change,
                under_repair_quantity_change, reference_type, reference_id, reason, created_by
            ) VALUES (
                v_existing.product_variant_id, 'InventoryCorrection', -v_layer.remaining_quantity,
                -v_layer.damaged_quantity, -v_layer.under_repair_quantity,
                'StockBatch', p_batch_id, 'Confirmed batch variant removed', auth.uid()
            );
            DELETE FROM public.stock_layers WHERE id = v_layer.id;
        END IF;
        DELETE FROM public.stock_batch_items WHERE id = v_existing.id;
    END LOOP;

    -- Update existing variant quantities and their inventory layers.
    FOR v_item IN SELECT product_variant_id, quantity FROM batch_quantity_edit_rows LOOP
        SELECT * INTO v_existing
        FROM public.stock_batch_items
        WHERE stock_batch_id = p_batch_id AND product_variant_id = v_item.product_variant_id;

        IF FOUND THEN
            v_delta := v_item.quantity - v_existing.quantity;
            SELECT * INTO v_layer FROM public.stock_layers
            WHERE stock_batch_item_id = v_existing.id FOR UPDATE;
            IF NOT FOUND THEN
                RAISE EXCEPTION 'Confirmed batch item is missing its stock layer';
            END IF;
            IF v_layer.remaining_quantity + v_delta < v_layer.damaged_quantity + v_layer.under_repair_quantity THEN
                RAISE EXCEPTION 'Quantity cannot be reduced below damaged and under-repair pieces';
            END IF;

            UPDATE public.stock_batch_items SET quantity = v_item.quantity WHERE id = v_existing.id;
            UPDATE public.stock_layers
            SET original_quantity = original_quantity + v_delta,
                remaining_quantity = remaining_quantity + v_delta
            WHERE id = v_layer.id;
            UPDATE public.inventory_balances
            SET on_hand_quantity = on_hand_quantity + v_delta
            WHERE product_variant_id = v_item.product_variant_id;

            IF v_delta <> 0 THEN
                INSERT INTO public.inventory_movements(
                    product_variant_id, stock_layer_id, movement_type, quantity_change,
                    reference_type, reference_id, reason, created_by
                ) VALUES (
                    v_item.product_variant_id, v_layer.id, 'InventoryCorrection', v_delta,
                    'StockBatch', p_batch_id, 'Confirmed batch quantity edited', auth.uid()
                );
            END IF;
        ELSE
            INSERT INTO public.stock_batch_items(stock_batch_id, product_id, product_variant_id, quantity)
            VALUES (p_batch_id, v_batch.product_id, v_item.product_variant_id, v_item.quantity)
            RETURNING id INTO v_batch_item_id;

            INSERT INTO public.stock_layers(
                stock_batch_item_id, product_variant_id, original_quantity, remaining_quantity,
                damaged_quantity, under_repair_quantity, initial_unit_cost, current_unit_cost, received_at
            ) VALUES (
                v_batch_item_id, v_item.product_variant_id, v_item.quantity, v_item.quantity,
                0, 0, 0, 0, COALESCE(v_batch.received_date::TIMESTAMPTZ, NOW())
            ) RETURNING * INTO v_layer;

            INSERT INTO public.inventory_balances(
                product_variant_id, on_hand_quantity, damaged_quantity, under_repair_quantity
            ) VALUES (v_item.product_variant_id, v_item.quantity, 0, 0)
            ON CONFLICT (product_variant_id) DO UPDATE
            SET on_hand_quantity = public.inventory_balances.on_hand_quantity + EXCLUDED.on_hand_quantity;

            INSERT INTO public.inventory_movements(
                product_variant_id, stock_layer_id, movement_type, quantity_change,
                reference_type, reference_id, reason, created_by
            ) VALUES (
                v_item.product_variant_id, v_layer.id, 'StockReceived', v_item.quantity,
                'StockBatch', p_batch_id, 'Confirmed batch quantity added', auth.uid()
            );
        END IF;
    END LOOP;

    SELECT cost_per_piece INTO v_cost_per_piece
    FROM public.calculate_batch_cost_summary(p_batch_id);

    UPDATE public.stock_layers layer
    SET initial_unit_cost = v_cost_per_piece,
        current_unit_cost = v_cost_per_piece
    FROM public.stock_batch_items item
    WHERE item.stock_batch_id = p_batch_id
      AND layer.stock_batch_item_id = item.id;

    RETURN p_batch_id;
END;
$$;

REVOKE ALL ON FUNCTION public.replace_draft_stock_batch_items(UUID, JSONB) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.replace_draft_stock_batch_items(UUID, JSONB) FROM anon;
GRANT EXECUTE ON FUNCTION public.replace_draft_stock_batch_items(UUID, JSONB) TO authenticated;
