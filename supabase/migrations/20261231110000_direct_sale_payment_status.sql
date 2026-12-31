-- Direct sales may be completed before payment is received. Marking a
-- completed sale paid creates its payment transaction; unpaid sales have none.

CREATE OR REPLACE FUNCTION public.save_direct_sale_with_payment_status(
    p_order_id UUID DEFAULT NULL,
    p_customer_name TEXT DEFAULT NULL,
    p_customer_phone TEXT DEFAULT NULL,
    p_notes TEXT DEFAULT NULL,
    p_financial_account_id UUID DEFAULT NULL,
    p_complete BOOLEAN DEFAULT FALSE,
    p_paid BOOLEAN DEFAULT TRUE,
    p_items JSONB DEFAULT '[]'::JSONB,
    p_sale_date DATE DEFAULT CURRENT_DATE
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_order_id UUID;
BEGIN
    IF COALESCE(auth.jwt() -> 'app_metadata' ->> 'role', '') <> 'manager' THEN
        RAISE EXCEPTION 'Manager access is required';
    END IF;
    IF p_paid AND NOT p_complete THEN
        RAISE EXCEPTION 'A draft direct sale cannot be marked paid';
    END IF;

    IF p_order_id IS NULL THEN
        v_order_id := public.save_direct_sale(
            NULL, p_customer_name, p_customer_phone, p_notes,
            p_financial_account_id, p_complete, p_items, p_sale_date
        );
    ELSE
        v_order_id := public.edit_direct_sale(
            p_order_id, p_customer_name, p_customer_phone, p_notes,
            p_financial_account_id, p_complete, p_items, p_sale_date
        );
    END IF;

    IF p_complete AND NOT p_paid THEN
        DELETE FROM public.financial_movements
        WHERE order_transaction_id IN (
            SELECT id FROM public.order_transactions
            WHERE order_id = v_order_id AND source = 'direct_sale'
        );
        DELETE FROM public.order_transactions
        WHERE order_id = v_order_id AND source = 'direct_sale';
        UPDATE public.shopify_orders
        SET financial_status = 'unpaid'
        WHERE id = v_order_id;
    END IF;

    RETURN v_order_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.set_direct_sale_payment_status(
    p_order_id UUID,
    p_paid BOOLEAN,
    p_financial_account_id UUID DEFAULT NULL
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_order public.shopify_orders%ROWTYPE;
    v_transaction_id UUID;
    v_paid_at TIMESTAMPTZ;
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
    IF v_order.direct_sale_status <> 'completed' THEN
        RAISE EXCEPTION 'Only completed direct sales can have payment status changed';
    END IF;

    IF NOT p_paid THEN
        DELETE FROM public.financial_movements
        WHERE order_transaction_id IN (
            SELECT id FROM public.order_transactions
            WHERE order_id = p_order_id AND source = 'direct_sale'
        );
        DELETE FROM public.order_transactions
        WHERE order_id = p_order_id AND source = 'direct_sale';
        UPDATE public.shopify_orders SET financial_status = 'unpaid' WHERE id = p_order_id;
        RETURN;
    END IF;

    IF p_financial_account_id IS NULL OR NOT EXISTS (
        SELECT 1 FROM public.financial_accounts
        WHERE id = p_financial_account_id AND name IN ('Cash', 'Visa') AND is_active
    ) THEN
        RAISE EXCEPTION 'Choose an active Cash or Visa account to record payment';
    END IF;

    v_paid_at := COALESCE(
        v_order.sale_recognized_at,
        (COALESCE(v_order.direct_sale_date, CURRENT_DATE)::TIMESTAMP AT TIME ZONE 'Africa/Cairo')
    );

    SELECT id INTO v_transaction_id
    FROM public.order_transactions
    WHERE order_id = p_order_id AND source = 'direct_sale'
    ORDER BY created_at DESC
    LIMIT 1;

    IF v_transaction_id IS NULL THEN
        INSERT INTO public.order_transactions (
            order_id, source, direction, amount, status, transaction_type,
            recognized_at, created_by, financial_account_id, notes, occurred_at
        ) VALUES (
            p_order_id, 'direct_sale', 'inflow', v_order.total_order_price,
            'settled', 'sale_revenue', v_paid_at, auth.uid(),
            p_financial_account_id, 'Direct sale payment', v_paid_at
        );
    ELSE
        UPDATE public.order_transactions
        SET amount = v_order.total_order_price,
            status = 'settled',
            financial_account_id = p_financial_account_id,
            occurred_at = v_paid_at,
            recognized_at = v_paid_at
        WHERE id = v_transaction_id;
    END IF;

    UPDATE public.shopify_orders SET financial_status = 'paid' WHERE id = p_order_id;
END;
$$;

REVOKE ALL ON FUNCTION public.save_direct_sale_with_payment_status(UUID, TEXT, TEXT, TEXT, UUID, BOOLEAN, BOOLEAN, JSONB, DATE) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.set_direct_sale_payment_status(UUID, BOOLEAN, UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.save_direct_sale_with_payment_status(UUID, TEXT, TEXT, TEXT, UUID, BOOLEAN, BOOLEAN, JSONB, DATE) TO authenticated;
GRANT EXECUTE ON FUNCTION public.set_direct_sale_payment_status(UUID, BOOLEAN, UUID) TO authenticated;
