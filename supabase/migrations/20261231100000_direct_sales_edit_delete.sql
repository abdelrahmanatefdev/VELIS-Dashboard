-- Allow managers to edit or delete completed direct sales safely.
-- Completed sale changes restore prior FIFO allocations, remove the linked
-- payment movement, and then use the existing direct-sale save workflow.

CREATE OR REPLACE FUNCTION public.restore_direct_sale_stock(p_order_id UUID)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_allocation RECORD;
BEGIN
    IF COALESCE(auth.jwt() -> 'app_metadata' ->> 'role', '') <> 'manager' THEN
        RAISE EXCEPTION 'Manager access is required';
    END IF;

    FOR v_allocation IN
        SELECT allocation.stock_layer_id, allocation.quantity,
               item.variant_id, item.id AS order_item_id
        FROM public.order_items item
        JOIN public.order_item_stock_allocations allocation
          ON allocation.order_item_id = item.id
        WHERE item.order_id = p_order_id
        FOR UPDATE OF allocation
    LOOP
        UPDATE public.stock_layers
        SET remaining_quantity = remaining_quantity + v_allocation.quantity
        WHERE id = v_allocation.stock_layer_id;

        UPDATE public.inventory_balances
        SET on_hand_quantity = on_hand_quantity + v_allocation.quantity
        WHERE product_variant_id = v_allocation.variant_id;

        INSERT INTO public.inventory_movements (
            product_variant_id, stock_layer_id, movement_type,
            quantity_change, damaged_quantity_change, under_repair_quantity_change,
            reference_type, reference_id, reason, created_by
        ) VALUES (
            v_allocation.variant_id, v_allocation.stock_layer_id, 'InventoryCorrection',
            v_allocation.quantity, 0, 0,
            'DirectSale', v_allocation.order_item_id,
            'Stock restored while editing or deleting a direct sale', auth.uid()
        );
    END LOOP;

    DELETE FROM public.financial_movements
    WHERE order_transaction_id IN (
        SELECT id FROM public.order_transactions
        WHERE order_id = p_order_id AND source = 'direct_sale'
    );
    DELETE FROM public.order_transactions
    WHERE order_id = p_order_id AND source = 'direct_sale';
END;
$$;

CREATE OR REPLACE FUNCTION public.edit_direct_sale(
    p_order_id UUID,
    p_customer_name TEXT DEFAULT NULL,
    p_customer_phone TEXT DEFAULT NULL,
    p_notes TEXT DEFAULT NULL,
    p_financial_account_id UUID DEFAULT NULL,
    p_complete BOOLEAN DEFAULT FALSE,
    p_items JSONB DEFAULT '[]'::JSONB,
    p_sale_date DATE DEFAULT CURRENT_DATE
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_order public.shopify_orders%ROWTYPE;
BEGIN
    IF COALESCE(auth.jwt() -> 'app_metadata' ->> 'role', '') <> 'manager' THEN
        RAISE EXCEPTION 'Manager access is required';
    END IF;

    SELECT * INTO v_order
    FROM public.shopify_orders
    WHERE id = p_order_id AND order_source = 'direct'
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Direct sale not found';
    END IF;

    IF v_order.direct_sale_status = 'completed' THEN
        PERFORM public.restore_direct_sale_stock(p_order_id);
        UPDATE public.shopify_orders
        SET direct_sale_status = 'draft',
            sale_status = 'not_recognized',
            sale_recognized_at = NULL,
            financial_status = 'unpaid'
        WHERE id = p_order_id;
    END IF;

    RETURN public.save_direct_sale(
        p_order_id, p_customer_name, p_customer_phone, p_notes,
        p_financial_account_id, p_complete, p_items, p_sale_date
    );
END;
$$;

CREATE OR REPLACE FUNCTION public.delete_direct_sale(p_order_id UUID)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_order public.shopify_orders%ROWTYPE;
BEGIN
    IF COALESCE(auth.jwt() -> 'app_metadata' ->> 'role', '') <> 'manager' THEN
        RAISE EXCEPTION 'Manager access is required';
    END IF;

    SELECT * INTO v_order
    FROM public.shopify_orders
    WHERE id = p_order_id AND order_source = 'direct'
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Direct sale not found';
    END IF;

    IF v_order.direct_sale_status = 'completed' THEN
        PERFORM public.restore_direct_sale_stock(p_order_id);
    END IF;

    DELETE FROM public.shopify_orders WHERE id = p_order_id;
END;
$$;

REVOKE ALL ON FUNCTION public.restore_direct_sale_stock(UUID) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.edit_direct_sale(UUID, TEXT, TEXT, TEXT, UUID, BOOLEAN, JSONB, DATE) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.delete_direct_sale(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.edit_direct_sale(UUID, TEXT, TEXT, TEXT, UUID, BOOLEAN, JSONB, DATE) TO authenticated;
GRANT EXECUTE ON FUNCTION public.delete_direct_sale(UUID) TO authenticated;
