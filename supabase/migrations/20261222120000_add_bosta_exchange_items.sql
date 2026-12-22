-- Track replacement and returned pieces independently of the original sale.
CREATE TABLE IF NOT EXISTS public.bosta_exchange_items (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    bosta_shipment_id UUID NOT NULL REFERENCES public.bosta_shipments(id) ON DELETE CASCADE,
    position INTEGER NOT NULL CHECK (position > 0),
    outgoing_variant_id UUID REFERENCES public.product_variants(id) ON DELETE RESTRICT,
    outgoing_deducted_at TIMESTAMPTZ,
    return_stock_layer_id UUID REFERENCES public.stock_layers(id) ON DELETE RESTRICT,
    return_disposition TEXT CHECK (return_disposition IN ('restocked', 'damaged', 'under_repair')),
    returned_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (bosta_shipment_id, position)
);

CREATE TABLE IF NOT EXISTS public.bosta_exchange_stock_allocations (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    exchange_item_id UUID NOT NULL REFERENCES public.bosta_exchange_items(id) ON DELETE CASCADE,
    stock_layer_id UUID NOT NULL REFERENCES public.stock_layers(id) ON DELETE RESTRICT,
    unit_cost NUMERIC(14,4) NOT NULL CHECK (unit_cost >= 0),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (exchange_item_id)
);

ALTER TABLE public.bosta_exchange_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.bosta_exchange_stock_allocations ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS manager_full_access ON public.bosta_exchange_items;
DROP POLICY IF EXISTS manager_full_access ON public.bosta_exchange_stock_allocations;
CREATE POLICY manager_full_access ON public.bosta_exchange_items FOR ALL TO authenticated
    USING ((SELECT auth.jwt() -> 'app_metadata' ->> 'role') = 'manager')
    WITH CHECK ((SELECT auth.jwt() -> 'app_metadata' ->> 'role') = 'manager');
CREATE POLICY manager_full_access ON public.bosta_exchange_stock_allocations FOR ALL TO authenticated
    USING ((SELECT auth.jwt() -> 'app_metadata' ->> 'role') = 'manager')
    WITH CHECK ((SELECT auth.jwt() -> 'app_metadata' ->> 'role') = 'manager');
GRANT SELECT, INSERT, UPDATE, DELETE ON public.bosta_exchange_items, public.bosta_exchange_stock_allocations TO authenticated;

-- One piece per exchange item permits different variants in the same shipment.
CREATE OR REPLACE FUNCTION public.process_bosta_exchange_item(
    p_item_id UUID,
    p_outgoing_variant_id UUID DEFAULT NULL,
    p_return_layer_id UUID DEFAULT NULL,
    p_disposition TEXT DEFAULT NULL
) RETURNS VOID LANGUAGE plpgsql AS $$
DECLARE
    v_item public.bosta_exchange_items%ROWTYPE;
    v_shipment public.bosta_shipments%ROWTYPE;
    v_layer public.stock_layers%ROWTYPE;
BEGIN
    SELECT * INTO v_item FROM public.bosta_exchange_items WHERE id = p_item_id FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'Exchange item not found'; END IF;
    SELECT * INTO v_shipment FROM public.bosta_shipments WHERE id = v_item.bosta_shipment_id;
    IF v_shipment.type <> 'EXCHANGE' THEN RAISE EXCEPTION 'Shipment is not an exchange'; END IF;

    IF p_outgoing_variant_id IS NOT NULL THEN
        IF v_item.outgoing_deducted_at IS NOT NULL AND v_item.outgoing_variant_id <> p_outgoing_variant_id THEN
            RAISE EXCEPTION 'Cannot change the replacement after stock was deducted';
        END IF;
        UPDATE public.bosta_exchange_items SET outgoing_variant_id = p_outgoing_variant_id WHERE id = v_item.id;
        v_item.outgoing_variant_id := p_outgoing_variant_id;
    END IF;

    IF v_item.outgoing_variant_id IS NOT NULL AND v_item.outgoing_deducted_at IS NULL
       AND v_shipment.state_code IN (21, 41, 45, 46) THEN
        SELECT * INTO v_layer FROM public.stock_layers
        WHERE product_variant_id = v_item.outgoing_variant_id
          AND remaining_quantity - damaged_quantity - under_repair_quantity > 0
        ORDER BY received_at, created_at, id LIMIT 1 FOR UPDATE;
        IF NOT FOUND THEN RAISE EXCEPTION 'Insufficient available stock for replacement'; END IF;
        UPDATE public.stock_layers SET remaining_quantity = remaining_quantity - 1 WHERE id = v_layer.id;
        UPDATE public.inventory_balances SET on_hand_quantity = on_hand_quantity - 1
            WHERE product_variant_id = v_item.outgoing_variant_id;
        INSERT INTO public.bosta_exchange_stock_allocations(exchange_item_id, stock_layer_id, unit_cost)
            VALUES (v_item.id, v_layer.id, v_layer.current_unit_cost);
        INSERT INTO public.inventory_movements(product_variant_id, stock_layer_id, movement_type, quantity_change,
            reference_type, reference_id, reason, created_by)
        VALUES (v_item.outgoing_variant_id, v_layer.id, 'SaleShipped', -1, 'BostaExchange', v_item.id,
            'Exchange replacement shipped', auth.uid());
        UPDATE public.bosta_exchange_items SET outgoing_deducted_at = NOW() WHERE id = v_item.id;
    END IF;

    IF p_return_layer_id IS NOT NULL OR p_disposition IS NOT NULL THEN
        IF v_shipment.state_code IS DISTINCT FROM 46 THEN RAISE EXCEPTION 'Exchange has not returned to business'; END IF;
        IF v_item.returned_at IS NOT NULL THEN RAISE EXCEPTION 'Exchange return already recorded'; END IF;
        IF p_return_layer_id IS NULL OR p_disposition IS NULL OR p_disposition NOT IN ('restocked', 'damaged', 'under_repair') THEN
            RAISE EXCEPTION 'Select a return stock layer and disposition';
        END IF;
        SELECT * INTO v_layer FROM public.stock_layers WHERE id = p_return_layer_id FOR UPDATE;
        IF NOT FOUND THEN RAISE EXCEPTION 'Return stock layer not found'; END IF;
        UPDATE public.stock_layers SET original_quantity = GREATEST(original_quantity, remaining_quantity + 1),
            remaining_quantity = remaining_quantity + 1,
            damaged_quantity = damaged_quantity + CASE WHEN p_disposition = 'damaged' THEN 1 ELSE 0 END,
            under_repair_quantity = under_repair_quantity + CASE WHEN p_disposition = 'under_repair' THEN 1 ELSE 0 END
        WHERE id = v_layer.id;
        INSERT INTO public.inventory_balances(product_variant_id, on_hand_quantity, damaged_quantity, under_repair_quantity)
        VALUES (v_layer.product_variant_id, 1, CASE WHEN p_disposition = 'damaged' THEN 1 ELSE 0 END,
            CASE WHEN p_disposition = 'under_repair' THEN 1 ELSE 0 END)
        ON CONFLICT (product_variant_id) DO UPDATE SET
            on_hand_quantity = inventory_balances.on_hand_quantity + 1,
            damaged_quantity = inventory_balances.damaged_quantity + EXCLUDED.damaged_quantity,
            under_repair_quantity = inventory_balances.under_repair_quantity + EXCLUDED.under_repair_quantity;
        INSERT INTO public.inventory_movements(product_variant_id, stock_layer_id, movement_type, quantity_change,
            damaged_quantity_change, under_repair_quantity_change, reference_type, reference_id, reason, created_by)
        VALUES (v_layer.product_variant_id, v_layer.id, CASE p_disposition WHEN 'damaged' THEN 'MarkedDamaged'
            WHEN 'under_repair' THEN 'MarkedUnderRepair' ELSE 'InventoryCorrection' END, 1,
            CASE WHEN p_disposition = 'damaged' THEN 1 ELSE 0 END, CASE WHEN p_disposition = 'under_repair' THEN 1 ELSE 0 END,
            'BostaExchange', v_item.id, 'Exchange item returned', auth.uid());
        UPDATE public.bosta_exchange_items SET return_stock_layer_id = v_layer.id,
            return_disposition = p_disposition, returned_at = NOW() WHERE id = v_item.id;
    END IF;
END;
$$;

CREATE OR REPLACE FUNCTION public.sync_bosta_exchange_items(p_shipment_id UUID, p_count INTEGER)
RETURNS VOID LANGUAGE plpgsql AS $$
DECLARE v_item RECORD;
BEGIN
    INSERT INTO public.bosta_exchange_items(bosta_shipment_id, position)
    SELECT p_shipment_id, n FROM generate_series(1, GREATEST(1, p_count)) n
    ON CONFLICT (bosta_shipment_id, position) DO NOTHING;
    FOR v_item IN SELECT id FROM public.bosta_exchange_items WHERE bosta_shipment_id = p_shipment_id LOOP
        BEGIN
            PERFORM public.process_bosta_exchange_item(v_item.id);
        EXCEPTION WHEN OTHERS THEN
            -- Keep the shipment synced. The manager can resolve unavailable stock in the order view.
            RAISE WARNING 'Exchange item % could not be processed: %', v_item.id, SQLERRM;
        END;
    END LOOP;
END;
$$;
GRANT EXECUTE ON FUNCTION public.process_bosta_exchange_item(UUID, UUID, UUID, TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.sync_bosta_exchange_items(UUID, INTEGER) TO authenticated;

-- Make existing exchange shipments available immediately after migration.
DO $$
DECLARE v_shipment RECORD;
BEGIN
    FOR v_shipment IN SELECT id, raw_payload FROM public.bosta_shipments WHERE type = 'EXCHANGE' LOOP
        PERFORM public.sync_bosta_exchange_items(v_shipment.id,
            CASE WHEN v_shipment.raw_payload #>> '{specs,packageDetails,itemsCount}' ~ '^[0-9]{1,3}$'
                THEN GREATEST(1, LEAST(500, (v_shipment.raw_payload #>> '{specs,packageDetails,itemsCount}')::INTEGER))
                ELSE 1 END);
    END LOOP;
END;
$$;
