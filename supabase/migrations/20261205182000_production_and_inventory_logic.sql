-- =========================================================
-- MIGRATION 005: PRODUCTION & INVENTORY BUSINESS LOGIC
-- =========================================================

-- 1. TABLE & VIEW GRANTS FOR AUTHENTICATED ROLE
GRANT USAGE ON SCHEMA public TO authenticated;

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.stock_batches TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.stock_batch_items TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.stock_batch_costs TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.stock_batch_expenses TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.stock_batch_cost_history TO authenticated;

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.stock_layers TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.inventory_balances TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.inventory_movements TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.order_item_stock_allocations TO authenticated;

GRANT SELECT ON public.inventory_available_stock TO authenticated;

-- 2. COST CALCULATION HELPER
CREATE OR REPLACE FUNCTION public.calculate_batch_cost_summary(
    p_batch_id UUID
)
RETURNS TABLE (
    total_production_cost NUMERIC(14,2),
    total_expenses NUMERIC(14,2),
    total_batch_cost NUMERIC(14,2),
    total_pieces INTEGER,
    cost_per_piece NUMERIC(14,4)
)
LANGUAGE plpgsql
STABLE
AS $$
DECLARE
    v_prod_cost NUMERIC(14,2);
    v_exp_cost NUMERIC(14,2);
    v_total_cost NUMERIC(14,2);
    v_pieces INTEGER;
BEGIN
    SELECT COALESCE(SUM(amount), 0)
    INTO v_prod_cost
    FROM public.stock_batch_costs
    WHERE stock_batch_id = p_batch_id;

    SELECT COALESCE(SUM(amount), 0)
    INTO v_exp_cost
    FROM public.stock_batch_expenses
    WHERE stock_batch_id = p_batch_id;

    SELECT sb.total_pieces
    INTO v_pieces
    FROM public.stock_batches sb
    WHERE sb.id = p_batch_id;

    IF v_pieces IS NULL THEN
        RAISE EXCEPTION 'Stock batch not found';
    END IF;

    v_total_cost := v_prod_cost + v_exp_cost;

    RETURN QUERY SELECT
        v_prod_cost,
        v_exp_cost,
        v_total_cost,
        v_pieces,
        CASE
            WHEN v_pieces > 0 THEN ROUND(v_total_cost / v_pieces, 4)
            ELSE 0::NUMERIC(14,4)
        END;
END;
$$;

-- 3. PREVENT BATCH ITEM QUANTITY EDITS AFTER CONFIRMATION
CREATE OR REPLACE FUNCTION public.guard_stock_batch_items_modification()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
DECLARE
    v_batch_id UUID;
    v_status VARCHAR(30);
BEGIN
    v_batch_id := COALESCE(NEW.stock_batch_id, OLD.stock_batch_id);

    SELECT status INTO v_status
    FROM public.stock_batches
    WHERE id = v_batch_id;

    IF v_status IS NULL THEN
        RAISE EXCEPTION 'Stock batch not found';
    END IF;

    IF v_status <> 'Draft' THEN
        RAISE EXCEPTION 'Batch item quantities cannot be modified once the batch is %', v_status;
    END IF;

    RETURN COALESCE(NEW, OLD);
END;
$$;

DROP TRIGGER IF EXISTS trg_guard_stock_batch_items ON public.stock_batch_items;
CREATE TRIGGER trg_guard_stock_batch_items
BEFORE INSERT OR UPDATE OR DELETE ON public.stock_batch_items
FOR EACH ROW
EXECUTE FUNCTION public.guard_stock_batch_items_modification();

-- 4. RECALCULATE CONFIRMED BATCH LAYER & ALLOCATION COSTS
CREATE OR REPLACE FUNCTION public.recalculate_confirmed_batch_costs(
    p_batch_id UUID
)
RETURNS NUMERIC(14,4)
LANGUAGE plpgsql
AS $$
DECLARE
    v_status VARCHAR(30);
    v_cost_per_piece NUMERIC(14,4);
BEGIN
    SELECT status INTO v_status
    FROM public.stock_batches
    WHERE id = p_batch_id
    FOR UPDATE;

    IF v_status IS NULL THEN
        RAISE EXCEPTION 'Stock batch not found';
    END IF;

    IF v_status <> 'Confirmed' THEN
        RETURN 0;
    END IF;

    SELECT cost_per_piece INTO v_cost_per_piece
    FROM public.calculate_batch_cost_summary(p_batch_id);

    UPDATE public.stock_layers sl
    SET current_unit_cost = v_cost_per_piece
    FROM public.stock_batch_items sbi
    WHERE sl.stock_batch_item_id = sbi.id
      AND sbi.stock_batch_id = p_batch_id;

    UPDATE public.order_item_stock_allocations oisa
    SET unit_cost = v_cost_per_piece
    FROM public.stock_layers sl
    JOIN public.stock_batch_items sbi ON sl.stock_batch_item_id = sbi.id
    WHERE oisa.stock_layer_id = sl.id
      AND sbi.stock_batch_id = p_batch_id;

    RETURN v_cost_per_piece;
END;
$$;

-- 5. CONFIRM STOCK BATCH (CREATES STOCK LAYERS, BALANCES, MOVEMENTS)
CREATE OR REPLACE FUNCTION public.confirm_stock_batch(
    p_batch_id UUID
)
RETURNS UUID
LANGUAGE plpgsql
AS $$
DECLARE
    v_batch public.stock_batches%ROWTYPE;
    v_cost_per_piece NUMERIC(14,4);
    v_received_at TIMESTAMPTZ;
    v_item RECORD;
    v_layer_id UUID;
BEGIN
    SELECT * INTO v_batch
    FROM public.stock_batches
    WHERE id = p_batch_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Stock batch not found';
    END IF;

    IF v_batch.status <> 'Draft' THEN
        RAISE EXCEPTION 'Only Draft batches can be confirmed (current status: %)', v_batch.status;
    END IF;

    IF v_batch.total_pieces <= 0 THEN
        RAISE EXCEPTION 'Cannot confirm a stock batch with zero pieces';
    END IF;

    SELECT cost_per_piece INTO v_cost_per_piece
    FROM public.calculate_batch_cost_summary(p_batch_id);

    v_received_at := COALESCE(v_batch.received_date::TIMESTAMPTZ, NOW());

    FOR v_item IN
        SELECT id, product_variant_id, quantity
        FROM public.stock_batch_items
        WHERE stock_batch_id = p_batch_id
        ORDER BY created_at ASC
    LOOP
        INSERT INTO public.stock_layers (
            stock_batch_item_id,
            product_variant_id,
            original_quantity,
            remaining_quantity,
            damaged_quantity,
            under_repair_quantity,
            initial_unit_cost,
            current_unit_cost,
            received_at
        )
        VALUES (
            v_item.id,
            v_item.product_variant_id,
            v_item.quantity,
            v_item.quantity,
            0,
            0,
            v_cost_per_piece,
            v_cost_per_piece,
            v_received_at
        )
        RETURNING id INTO v_layer_id;

        INSERT INTO public.inventory_balances (
            product_variant_id,
            on_hand_quantity,
            damaged_quantity,
            under_repair_quantity
        )
        VALUES (
            v_item.product_variant_id,
            v_item.quantity,
            0,
            0
        )
        ON CONFLICT (product_variant_id) DO UPDATE
        SET on_hand_quantity = public.inventory_balances.on_hand_quantity + EXCLUDED.on_hand_quantity;

        INSERT INTO public.inventory_movements (
            product_variant_id,
            stock_layer_id,
            movement_type,
            quantity_change,
            damaged_quantity_change,
            under_repair_quantity_change,
            reference_type,
            reference_id,
            reason,
            created_by
        )
        VALUES (
            v_item.product_variant_id,
            v_layer_id,
            'StockReceived',
            v_item.quantity,
            0,
            0,
            'StockBatch',
            p_batch_id,
            'Batch confirmed: ' || v_batch.batch_number,
            auth.uid()
        );
    END LOOP;

    UPDATE public.stock_batches
    SET status = 'Confirmed',
        received_date = COALESCE(received_date, CURRENT_DATE)
    WHERE id = p_batch_id;

    RETURN p_batch_id;
END;
$$;

-- 6. UPSERT BATCH COST WITH AUTOMATIC HISTORY & RECALCULATION
CREATE OR REPLACE FUNCTION public.upsert_stock_batch_cost(
    p_batch_id UUID,
    p_cost_type VARCHAR(30),
    p_amount NUMERIC(14,2),
    p_change_reason TEXT DEFAULT NULL
)
RETURNS UUID
LANGUAGE plpgsql
AS $$
DECLARE
    v_status VARCHAR(30);
    v_cost_id UUID;
    v_prev_amount NUMERIC(14,2);
BEGIN
    IF p_amount < 0 THEN
        RAISE EXCEPTION 'Cost amount cannot be negative';
    END IF;

    SELECT status INTO v_status
    FROM public.stock_batches
    WHERE id = p_batch_id
    FOR UPDATE;

    IF v_status IS NULL THEN
        RAISE EXCEPTION 'Stock batch not found';
    END IF;

    IF v_status = 'Closed' THEN
        RAISE EXCEPTION 'Cannot edit costs of a Closed batch';
    END IF;

    SELECT id, amount INTO v_cost_id, v_prev_amount
    FROM public.stock_batch_costs
    WHERE stock_batch_id = p_batch_id
      AND cost_type = p_cost_type;

    IF v_cost_id IS NULL THEN
        INSERT INTO public.stock_batch_costs (stock_batch_id, cost_type, amount)
        VALUES (p_batch_id, p_cost_type, p_amount)
        RETURNING id INTO v_cost_id;
        v_prev_amount := 0;
    ELSE
        UPDATE public.stock_batch_costs
        SET amount = p_amount
        WHERE id = v_cost_id;
    END IF;

    IF v_status = 'Confirmed' AND v_prev_amount IS DISTINCT FROM p_amount THEN
        INSERT INTO public.stock_batch_cost_history (
            stock_batch_id,
            stock_batch_cost_id,
            cost_type,
            description,
            previous_amount,
            new_amount,
            change_reason,
            changed_by
        )
        VALUES (
            p_batch_id,
            v_cost_id,
            p_cost_type,
            'Updated ' || p_cost_type || ' cost',
            v_prev_amount,
            p_amount,
            COALESCE(NULLIF(BTRIM(p_change_reason), ''), 'Confirmed batch cost update'),
            auth.uid()
        );

        PERFORM public.recalculate_confirmed_batch_costs(p_batch_id);
    END IF;

    RETURN v_cost_id;
END;
$$;

-- 7. ADD OR UPDATE BATCH EXPENSE WITH AUTOMATIC HISTORY & RECALCULATION
CREATE OR REPLACE FUNCTION public.add_stock_batch_expense(
    p_batch_id UUID,
    p_expense_type VARCHAR(30),
    p_description TEXT,
    p_amount NUMERIC(14,2),
    p_change_reason TEXT DEFAULT NULL
)
RETURNS UUID
LANGUAGE plpgsql
AS $$
DECLARE
    v_status VARCHAR(30);
    v_expense_id UUID;
BEGIN
    IF p_amount < 0 THEN
        RAISE EXCEPTION 'Expense amount cannot be negative';
    END IF;

    SELECT status INTO v_status
    FROM public.stock_batches
    WHERE id = p_batch_id
    FOR UPDATE;

    IF v_status IS NULL THEN
        RAISE EXCEPTION 'Stock batch not found';
    END IF;

    IF v_status = 'Closed' THEN
        RAISE EXCEPTION 'Cannot add expenses to a Closed batch';
    END IF;

    INSERT INTO public.stock_batch_expenses (
        stock_batch_id,
        expense_type,
        description,
        amount
    )
    VALUES (
        p_batch_id,
        p_expense_type,
        p_description,
        p_amount
    )
    RETURNING id INTO v_expense_id;

    IF v_status = 'Confirmed' THEN
        INSERT INTO public.stock_batch_cost_history (
            stock_batch_id,
            stock_batch_expense_id,
            expense_type,
            description,
            previous_amount,
            new_amount,
            change_reason,
            changed_by
        )
        VALUES (
            p_batch_id,
            v_expense_id,
            p_expense_type,
            COALESCE(p_description, 'Added ' || p_expense_type || ' expense'),
            0,
            p_amount,
            COALESCE(NULLIF(BTRIM(p_change_reason), ''), 'Added expense to confirmed batch'),
            auth.uid()
        );

        PERFORM public.recalculate_confirmed_batch_costs(p_batch_id);
    END IF;

    RETURN v_expense_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.update_stock_batch_expense(
    p_expense_id UUID,
    p_expense_type VARCHAR(30),
    p_description TEXT,
    p_amount NUMERIC(14,2),
    p_change_reason TEXT DEFAULT NULL
)
RETURNS UUID
LANGUAGE plpgsql
AS $$
DECLARE
    v_expense public.stock_batch_expenses%ROWTYPE;
    v_status VARCHAR(30);
BEGIN
    IF p_amount < 0 THEN
        RAISE EXCEPTION 'Expense amount cannot be negative';
    END IF;

    SELECT * INTO v_expense
    FROM public.stock_batch_expenses
    WHERE id = p_expense_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Batch expense not found';
    END IF;

    SELECT status INTO v_status
    FROM public.stock_batches
    WHERE id = v_expense.stock_batch_id
    FOR UPDATE;

    IF v_status = 'Closed' THEN
        RAISE EXCEPTION 'Cannot edit expenses of a Closed batch';
    END IF;

    UPDATE public.stock_batch_expenses
    SET expense_type = p_expense_type,
        description = p_description,
        amount = p_amount
    WHERE id = p_expense_id;

    IF v_status = 'Confirmed' AND v_expense.amount IS DISTINCT FROM p_amount THEN
        INSERT INTO public.stock_batch_cost_history (
            stock_batch_id,
            stock_batch_expense_id,
            expense_type,
            description,
            previous_amount,
            new_amount,
            change_reason,
            changed_by
        )
        VALUES (
            v_expense.stock_batch_id,
            p_expense_id,
            p_expense_type,
            COALESCE(p_description, 'Updated ' || p_expense_type || ' expense'),
            v_expense.amount,
            p_amount,
            COALESCE(NULLIF(BTRIM(p_change_reason), ''), 'Confirmed batch expense update'),
            auth.uid()
        );

        PERFORM public.recalculate_confirmed_batch_costs(v_expense.stock_batch_id);
    END IF;

    RETURN p_expense_id;
END;
$$;

-- 8. INVENTORY ADJUSTMENT & DAMAGED/REPAIR OPERATIONS
CREATE OR REPLACE FUNCTION public.adjust_stock_layer(
    p_stock_layer_id UUID,
    p_action VARCHAR(40),
    p_quantity INTEGER,
    p_reason TEXT DEFAULT NULL
)
RETURNS UUID
LANGUAGE plpgsql
AS $$
DECLARE
    v_layer public.stock_layers%ROWTYPE;
    v_available INTEGER;
    v_qty_change INTEGER := 0;
    v_damaged_change INTEGER := 0;
    v_repair_change INTEGER := 0;
    v_movement_id UUID;
BEGIN
    IF p_quantity <= 0 THEN
        RAISE EXCEPTION 'Quantity must be greater than zero';
    END IF;

    SELECT * INTO v_layer
    FROM public.stock_layers
    WHERE id = p_stock_layer_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Stock layer not found';
    END IF;

    v_available := v_layer.remaining_quantity - v_layer.damaged_quantity - v_layer.under_repair_quantity;

    IF p_action = 'ManualIncrease' THEN
        UPDATE public.stock_layers
        SET original_quantity = original_quantity + p_quantity,
            remaining_quantity = remaining_quantity + p_quantity
        WHERE id = p_stock_layer_id;

        UPDATE public.inventory_balances
        SET on_hand_quantity = on_hand_quantity + p_quantity
        WHERE product_variant_id = v_layer.product_variant_id;

        v_qty_change := p_quantity;

    ELSIF p_action = 'ManualDecrease' THEN
        IF NULLIF(BTRIM(p_reason), '') IS NULL THEN
            RAISE EXCEPTION 'A reason is required for manual stock reductions';
        END IF;

        IF v_available < p_quantity THEN
            RAISE EXCEPTION 'Insufficient available stock in this layer (available: %)', v_available;
        END IF;

        UPDATE public.stock_layers
        SET remaining_quantity = remaining_quantity - p_quantity
        WHERE id = p_stock_layer_id;

        UPDATE public.inventory_balances
        SET on_hand_quantity = on_hand_quantity - p_quantity
        WHERE product_variant_id = v_layer.product_variant_id;

        v_qty_change := -p_quantity;

    ELSIF p_action = 'MarkedDamaged' THEN
        IF v_available < p_quantity THEN
            RAISE EXCEPTION 'Insufficient available stock to mark as damaged (available: %)', v_available;
        END IF;

        UPDATE public.stock_layers
        SET damaged_quantity = damaged_quantity + p_quantity
        WHERE id = p_stock_layer_id;

        UPDATE public.inventory_balances
        SET damaged_quantity = damaged_quantity + p_quantity
        WHERE product_variant_id = v_layer.product_variant_id;

        v_damaged_change := p_quantity;

    ELSIF p_action = 'RestoredFromDamaged' THEN
        IF v_layer.damaged_quantity < p_quantity THEN
            RAISE EXCEPTION 'Cannot restore more than damaged quantity (%)', v_layer.damaged_quantity;
        END IF;

        UPDATE public.stock_layers
        SET damaged_quantity = damaged_quantity - p_quantity
        WHERE id = p_stock_layer_id;

        UPDATE public.inventory_balances
        SET damaged_quantity = damaged_quantity - p_quantity
        WHERE product_variant_id = v_layer.product_variant_id;

        v_damaged_change := -p_quantity;

    ELSIF p_action = 'MarkedUnderRepair' THEN
        IF v_available < p_quantity THEN
            RAISE EXCEPTION 'Insufficient available stock to mark under repair (available: %)', v_available;
        END IF;

        UPDATE public.stock_layers
        SET under_repair_quantity = under_repair_quantity + p_quantity
        WHERE id = p_stock_layer_id;

        UPDATE public.inventory_balances
        SET under_repair_quantity = under_repair_quantity + p_quantity
        WHERE product_variant_id = v_layer.product_variant_id;

        v_repair_change := p_quantity;

    ELSIF p_action = 'RestoredFromRepair' THEN
        IF v_layer.under_repair_quantity < p_quantity THEN
            RAISE EXCEPTION 'Cannot restore more than under-repair quantity (%)', v_layer.under_repair_quantity;
        END IF;

        UPDATE public.stock_layers
        SET under_repair_quantity = under_repair_quantity - p_quantity
        WHERE id = p_stock_layer_id;

        UPDATE public.inventory_balances
        SET under_repair_quantity = under_repair_quantity - p_quantity
        WHERE product_variant_id = v_layer.product_variant_id;

        v_repair_change := -p_quantity;

    ELSE
        RAISE EXCEPTION 'Unsupported inventory adjustment action: %', p_action;
    END IF;

    INSERT INTO public.inventory_movements (
        product_variant_id,
        stock_layer_id,
        movement_type,
        quantity_change,
        damaged_quantity_change,
        under_repair_quantity_change,
        reference_type,
        reference_id,
        reason,
        created_by
    )
    VALUES (
        v_layer.product_variant_id,
        p_stock_layer_id,
        p_action,
        v_qty_change,
        v_damaged_change,
        v_repair_change,
        'StockLayer',
        p_stock_layer_id,
        p_reason,
        auth.uid()
    )
    RETURNING id INTO v_movement_id;

    RETURN v_movement_id;
END;
$$;

-- 9. FIFO STOCK ALLOCATION ENGINE
CREATE OR REPLACE FUNCTION public.allocate_stock_fifo(
    p_order_item_id UUID,
    p_product_variant_id UUID,
    p_quantity INTEGER,
    p_movement_type VARCHAR(40) DEFAULT 'SaleShipped',
    p_reference_type VARCHAR(40) DEFAULT 'OrderItem',
    p_reference_id UUID DEFAULT NULL
)
RETURNS VOID
LANGUAGE plpgsql
AS $$
DECLARE
    v_remaining_to_allocate INTEGER := p_quantity;
    v_total_available INTEGER;
    v_layer RECORD;
    v_take INTEGER;
BEGIN
    IF p_quantity <= 0 THEN
        RAISE EXCEPTION 'Allocation quantity must be greater than zero';
    END IF;

    IF p_movement_type NOT IN ('SaleShipped', 'DirectSale') THEN
        RAISE EXCEPTION 'Invalid FIFO allocation movement type: %', p_movement_type;
    END IF;

    SELECT COALESCE(SUM(remaining_quantity - damaged_quantity - under_repair_quantity), 0)
    INTO v_total_available
    FROM public.stock_layers
    WHERE product_variant_id = p_product_variant_id;

    IF v_total_available < p_quantity THEN
        RAISE EXCEPTION 'Insufficient available stock for variant (requested: %, available: %)', p_quantity, v_total_available;
    END IF;

    FOR v_layer IN
        SELECT
            id,
            current_unit_cost,
            (remaining_quantity - damaged_quantity - under_repair_quantity) AS available_qty
        FROM public.stock_layers
        WHERE product_variant_id = p_product_variant_id
          AND (remaining_quantity - damaged_quantity - under_repair_quantity) > 0
        ORDER BY received_at ASC, created_at ASC
        FOR UPDATE
    LOOP
        EXIT WHEN v_remaining_to_allocate <= 0;

        v_take := LEAST(v_layer.available_qty, v_remaining_to_allocate);

        UPDATE public.stock_layers
        SET remaining_quantity = remaining_quantity - v_take
        WHERE id = v_layer.id;

        INSERT INTO public.order_item_stock_allocations (
            order_item_id,
            stock_layer_id,
            quantity,
            unit_cost
        )
        VALUES (
            p_order_item_id,
            v_layer.id,
            v_take,
            v_layer.current_unit_cost
        );

        INSERT INTO public.inventory_movements (
            product_variant_id,
            stock_layer_id,
            movement_type,
            quantity_change,
            damaged_quantity_change,
            under_repair_quantity_change,
            reference_type,
            reference_id,
            reason,
            created_by
        )
        VALUES (
            p_product_variant_id,
            v_layer.id,
            p_movement_type,
            -v_take,
            0,
            0,
            p_reference_type,
            COALESCE(p_reference_id, p_order_item_id),
            'FIFO stock allocation',
            auth.uid()
        );

        v_remaining_to_allocate := v_remaining_to_allocate - v_take;
    END LOOP;

    UPDATE public.inventory_balances
    SET on_hand_quantity = on_hand_quantity - p_quantity
    WHERE product_variant_id = p_product_variant_id;
END;
$$;

GRANT EXECUTE ON FUNCTION public.calculate_batch_cost_summary(UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION public.recalculate_confirmed_batch_costs(UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION public.confirm_stock_batch(UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION public.upsert_stock_batch_cost(UUID, VARCHAR, NUMERIC, TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.add_stock_batch_expense(UUID, VARCHAR, TEXT, NUMERIC, TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.update_stock_batch_expense(UUID, VARCHAR, TEXT, NUMERIC, TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.adjust_stock_layer(UUID, VARCHAR, INTEGER, TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.allocate_stock_fifo(UUID, UUID, INTEGER, VARCHAR, VARCHAR, UUID) TO authenticated;
