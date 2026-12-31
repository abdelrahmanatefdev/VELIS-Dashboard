-- Add editable sale dates and replace any previously deployed direct-sale RPC signature.
ALTER TABLE public.shopify_orders ADD COLUMN IF NOT EXISTS direct_sale_date DATE;
DROP INDEX IF EXISTS public.idx_shopify_orders_direct_sales;
CREATE INDEX idx_shopify_orders_direct_sales
    ON public.shopify_orders(direct_sale_status, direct_sale_date DESC, created_at DESC)
    WHERE order_source = 'direct';
DROP FUNCTION IF EXISTS public.save_direct_sale(UUID, TEXT, TEXT, TEXT, UUID, BOOLEAN, JSONB);
DROP FUNCTION IF EXISTS public.save_direct_sale(UUID, TEXT, TEXT, TEXT, UUID, BOOLEAN, JSONB, DATE);
CREATE OR REPLACE FUNCTION public.save_direct_sale(
    p_order_id UUID DEFAULT NULL,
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
AS $$
DECLARE
    v_order_id UUID;
    v_order public.shopify_orders%ROWTYPE;
    v_item RECORD;
    v_item_id UUID;
    v_item_count INTEGER;
    v_inserted_count INTEGER;
    v_total NUMERIC(12,2);
    v_cost NUMERIC(14,4);
    v_now TIMESTAMPTZ := NOW();
    v_sale_at TIMESTAMPTZ := (COALESCE(p_sale_date, CURRENT_DATE)::TIMESTAMP AT TIME ZONE 'Africa/Cairo');
BEGIN
    IF p_items IS NULL OR jsonb_typeof(p_items) <> 'array' OR jsonb_array_length(p_items) = 0 THEN
        RAISE EXCEPTION 'Add at least one product variant to the sale';
    END IF;

    IF EXISTS (
        SELECT 1
        FROM jsonb_to_recordset(p_items) AS i(variant_id UUID, quantity INTEGER, unit_selling_price NUMERIC)
        WHERE i.variant_id IS NULL OR i.quantity IS NULL OR i.quantity <= 0
           OR i.unit_selling_price IS NULL OR i.unit_selling_price <= 0
    ) THEN
        RAISE EXCEPTION 'Each sale line needs a variant, positive quantity and positive unit price';
    END IF;

    SELECT COUNT(*), ROUND(SUM(i.quantity * i.unit_selling_price), 2)
    INTO v_item_count, v_total
    FROM jsonb_to_recordset(p_items) AS i(variant_id UUID, quantity INTEGER, unit_selling_price NUMERIC);

    IF p_complete THEN
        IF p_financial_account_id IS NULL OR NOT EXISTS (
            SELECT 1 FROM public.financial_accounts
            WHERE id = p_financial_account_id AND name IN ('Cash', 'Visa') AND is_active
        ) THEN
            RAISE EXCEPTION 'Choose an active Cash or Visa account to complete the sale';
        END IF;
    END IF;

    IF p_order_id IS NULL THEN
        INSERT INTO public.shopify_orders (
            order_source, direct_sale_status, direct_sale_date, sale_status, sale_recognized_at,
            order_number, customer_name, customer_phone, notes, order_subtotal,
            total_order_price, financial_status, created_by
        ) VALUES (
            'direct', CASE WHEN p_complete THEN 'completed' ELSE 'draft' END,
            COALESCE(p_sale_date, CURRENT_DATE),
            CASE WHEN p_complete THEN 'recognized' ELSE 'not_recognized' END,
            CASE WHEN p_complete THEN v_sale_at ELSE NULL END,
            'DS-' || TO_CHAR(v_now, 'YYYYMMDD') || '-' || UPPER(SUBSTRING(REPLACE(gen_random_uuid()::TEXT, '-', '') FROM 1 FOR 8)),
            NULLIF(BTRIM(p_customer_name), ''), NULLIF(BTRIM(p_customer_phone), ''),
            NULLIF(BTRIM(p_notes), ''), v_total, v_total,
            CASE WHEN p_complete THEN 'paid' ELSE 'unpaid' END, auth.uid()
        ) RETURNING id INTO v_order_id;
    ELSE
        SELECT * INTO v_order
        FROM public.shopify_orders
        WHERE id = p_order_id AND order_source = 'direct' AND direct_sale_status = 'draft'
        FOR UPDATE;
        IF NOT FOUND THEN
            RAISE EXCEPTION 'Only a direct sale draft can be edited or completed';
        END IF;
        v_order_id := v_order.id;
        UPDATE public.shopify_orders SET
            direct_sale_status = CASE WHEN p_complete THEN 'completed' ELSE 'draft' END,
            direct_sale_date = COALESCE(p_sale_date, CURRENT_DATE),
            sale_status = CASE WHEN p_complete THEN 'recognized' ELSE 'not_recognized' END,
            sale_recognized_at = CASE WHEN p_complete THEN v_sale_at ELSE NULL END,
            customer_name = NULLIF(BTRIM(p_customer_name), ''),
            customer_phone = NULLIF(BTRIM(p_customer_phone), ''),
            notes = NULLIF(BTRIM(p_notes), ''),
            order_subtotal = v_total,
            total_order_price = v_total,
            financial_status = CASE WHEN p_complete THEN 'paid' ELSE 'unpaid' END
        WHERE id = v_order_id;
        DELETE FROM public.order_items WHERE order_id = v_order_id;
    END IF;

    INSERT INTO public.order_items (
        order_id, variant_id, sku_snapshot, item_name, quantity, unit_selling_price
    )
    SELECT
        v_order_id,
        v.id,
        v.sku,
        p.name || ' · ' || COALESCE(s.name, '') || CASE WHEN c.name IS NOT NULL THEN ' / ' || c.name ELSE '' END,
        i.quantity,
        i.unit_selling_price
    FROM jsonb_to_recordset(p_items) AS i(variant_id UUID, quantity INTEGER, unit_selling_price NUMERIC)
    JOIN public.product_variants v ON v.id = i.variant_id AND v.is_active
    JOIN public.products p ON p.id = v.product_id AND p.is_active
    LEFT JOIN public.product_sizes s ON s.id = v.product_size_id
    LEFT JOIN public.product_colors c ON c.id = v.product_color_id;
    GET DIAGNOSTICS v_inserted_count = ROW_COUNT;
    IF v_inserted_count <> v_item_count THEN
        RAISE EXCEPTION 'One or more selected product variants are unavailable';
    END IF;

    IF p_complete THEN
        FOR v_item IN
            SELECT id, variant_id, quantity
            FROM public.order_items
            WHERE order_id = v_order_id
            ORDER BY created_at, id
        LOOP
            PERFORM public.allocate_stock_fifo(
                v_item.id, v_item.variant_id, v_item.quantity,
                'DirectSale', 'OrderItem', v_item.id
            );
            SELECT ROUND(SUM(total_cost) / NULLIF(SUM(quantity), 0), 4)
            INTO v_cost
            FROM public.order_item_stock_allocations
            WHERE order_item_id = v_item.id;
            UPDATE public.order_items
            SET is_stock_deducted = TRUE, unit_cost_expense = COALESCE(v_cost, 0)
            WHERE id = v_item.id;
        END LOOP;

        INSERT INTO public.order_transactions (
            order_id, source, direction, amount, status, transaction_type,
            recognized_at, created_by, financial_account_id, notes, occurred_at
        ) VALUES (
            v_order_id, 'direct_sale', 'inflow', v_total, 'settled', 'sale_revenue',
            v_sale_at, auth.uid(), p_financial_account_id, 'Direct sale payment', v_sale_at
        );
    END IF;

    RETURN v_order_id;
END;
$$;

REVOKE ALL ON FUNCTION public.save_direct_sale(UUID, TEXT, TEXT, TEXT, UUID, BOOLEAN, JSONB, DATE) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.save_direct_sale(UUID, TEXT, TEXT, TEXT, UUID, BOOLEAN, JSONB, DATE) TO authenticated;
