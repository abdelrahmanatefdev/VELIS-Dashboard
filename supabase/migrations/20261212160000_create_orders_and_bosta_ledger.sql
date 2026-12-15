-- =========================================================
-- MIGRATION 006: ORDERS, BOSTA SHIPMENTS & MONEY LEDGER
-- =========================================================

-- 1. SHOPIFY_ORDERS (Master Commercial Record)
-- Populated from Bosta responses initially; ready for future Shopify webhooks.
CREATE TABLE public.shopify_orders (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    shopify_order_id TEXT UNIQUE,
    order_number TEXT NOT NULL,

    customer_name TEXT,
    customer_phone TEXT,
    customer_email TEXT,

    shipping_city TEXT,
    shipping_address TEXT,

    payment_gateway_type VARCHAR(30) NOT NULL DEFAULT 'cod_full'
        CHECK (payment_gateway_type IN ('instapay_full', 'instapay_deposit', 'cod_full')),

    order_subtotal NUMERIC(12,2) NOT NULL DEFAULT 0,
    shopify_shipping_charged NUMERIC(12,2) NOT NULL DEFAULT 0,
    shopify_discounts NUMERIC(12,2) NOT NULL DEFAULT 0,
    total_order_price NUMERIC(12,2) NOT NULL DEFAULT 0,

    financial_status VARCHAR(30) NOT NULL DEFAULT 'unpaid'
        CHECK (financial_status IN ('unpaid', 'partially_paid', 'paid', 'refunded', 'partially_refunded')),

    fulfillment_status TEXT,
    return_disposition_status VARCHAR(20) NOT NULL DEFAULT 'none'
        CHECK (return_disposition_status IN ('none', 'pending', 'resolved')),

    notes TEXT,
    tags TEXT[] NOT NULL DEFAULT '{}',

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_shopify_orders_order_number
    ON public.shopify_orders(order_number);

-- 2. ORDER_ITEMS (Links Orders to Product Variants & FIFO Stock Cost)
CREATE TABLE public.order_items (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    order_id UUID NOT NULL
        REFERENCES public.shopify_orders(id) ON DELETE CASCADE,

    variant_id UUID
        REFERENCES public.product_variants(id) ON DELETE RESTRICT,

    stock_batch_id UUID
        REFERENCES public.stock_batches(id) ON DELETE SET NULL,

    sku_snapshot TEXT,
    item_name TEXT,

    quantity INTEGER NOT NULL CHECK (quantity > 0),
    unit_selling_price NUMERIC(12,2) NOT NULL DEFAULT 0,
    unit_cost_expense NUMERIC(14,4) NOT NULL DEFAULT 0,

    item_status VARCHAR(30) NOT NULL DEFAULT 'active'
        CHECK (item_status IN ('active', 'returned_to_stock', 'damaged_lost', 'exchanged_out')),

    is_stock_deducted BOOLEAN NOT NULL DEFAULT FALSE,
    return_disposition VARCHAR(20)
        CHECK (return_disposition IN ('pending', 'restocked', 'damaged', 'under_repair')),

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_order_items_order_id ON public.order_items(order_id);
CREATE INDEX idx_order_items_variant_id ON public.order_items(variant_id);

-- Connect existing order_item_stock_allocations to order_items
ALTER TABLE public.order_item_stock_allocations
    ADD CONSTRAINT fk_order_allocations_order_item
    FOREIGN KEY (order_item_id)
    REFERENCES public.order_items(id)
    ON DELETE CASCADE;

-- 3. BOSTA_SHIPMENTS (Every Bosta Waybill Linked to an Order)
CREATE TABLE public.bosta_shipments (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    bosta_order_id TEXT NOT NULL UNIQUE,
    tracking_number TEXT NOT NULL UNIQUE,

    order_id UUID
        REFERENCES public.shopify_orders(id) ON DELETE SET NULL,

    shopify_order_id TEXT,
    business_reference TEXT,
    creation_src TEXT,

    type TEXT NOT NULL,
    old_type TEXT,
    state_code INTEGER,
    state_value TEXT,
    masked_state TEXT,
    is_confirmed_delivery BOOLEAN NOT NULL DEFAULT FALSE,

    receiver_name TEXT,
    receiver_phone TEXT,
    receiver_second_phone TEXT,
    receiver_ranking NUMERIC(6,2),

    dropoff_city TEXT,
    dropoff_zone TEXT,
    dropoff_district TEXT,
    dropoff_first_line TEXT,
    dropoff_second_line TEXT,
    dropoff_geo JSONB,

    current_cod NUMERIC(12,2) NOT NULL DEFAULT 0,
    original_cod NUMERIC(12,2) NOT NULL DEFAULT 0,
    collected_cod NUMERIC(12,2) NOT NULL DEFAULT 0,

    flex_is_eligible BOOLEAN NOT NULL DEFAULT FALSE,
    flex_amount_to_collect NUMERIC(12,2) NOT NULL DEFAULT 0,
    flex_is_collected BOOLEAN NOT NULL DEFAULT FALSE,
    flex_customer_rejected BOOLEAN NOT NULL DEFAULT FALSE,
    flex_status TEXT,

    estimated_fee_after_vat NUMERIC(12,2) NOT NULL DEFAULT 0,
    actual_bosta_fees NUMERIC(12,2) NOT NULL DEFAULT 0,
    fee_breakdown JSONB,

    deposited_amount NUMERIC(12,2) NOT NULL DEFAULT 0,
    is_wallet_settled BOOLEAN NOT NULL DEFAULT FALSE,
    deposited_at TIMESTAMPTZ,
    cashout_tx_id TEXT,

    delivery_attempts INTEGER NOT NULL DEFAULT 0,
    return_attempts INTEGER NOT NULL DEFAULT 0,
    total_attempts INTEGER NOT NULL DEFAULT 0,
    last_exception_code INTEGER,
    last_exception_reason TEXT,
    attempts_history JSONB,
    star_name TEXT,
    star_phone TEXT,

    forward_specs JSONB,
    return_specs JSONB,
    parcels_status JSONB,
    allow_to_open_package BOOLEAN NOT NULL DEFAULT FALSE,
    delivery_images TEXT[] NOT NULL DEFAULT '{}',
    sla_deadline TIMESTAMPTZ,
    is_delayed BOOLEAN NOT NULL DEFAULT FALSE,

    raw_payload JSONB,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_bosta_shipments_order_id ON public.bosta_shipments(order_id);
CREATE INDEX idx_bosta_shipments_state_code ON public.bosta_shipments(state_code);

-- 4. ORDER_TRANSACTIONS (Unified Money Ledger)
CREATE TABLE public.order_transactions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    order_id UUID NOT NULL
        REFERENCES public.shopify_orders(id) ON DELETE CASCADE,

    bosta_shipment_id UUID
        REFERENCES public.bosta_shipments(id) ON DELETE SET NULL,

    source VARCHAR(30) NOT NULL
        CHECK (source IN ('instapay', 'bosta_cod', 'bosta_flexship', 'bosta_fee', 'manual_adjustment')),

    direction VARCHAR(10) NOT NULL
        CHECK (direction IN ('inflow', 'outflow')),

    amount NUMERIC(12,2) NOT NULL CHECK (amount >= 0),
    reference_number TEXT,

    status VARCHAR(20) NOT NULL DEFAULT 'settled'
        CHECK (status IN ('pending', 'verified', 'settled')),

    notes TEXT,
    occurred_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_order_transactions_order_id ON public.order_transactions(order_id);
CREATE UNIQUE INDEX uq_bosta_ledger_entry
    ON public.order_transactions(bosta_shipment_id, source, direction, reference_number)
    WHERE bosta_shipment_id IS NOT NULL AND reference_number IS NOT NULL;

-- 5. BOSTA_WEBHOOK_LOGS (Idempotency & Debugging)
CREATE TABLE public.bosta_webhook_logs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    bosta_order_id TEXT,
    tracking_number TEXT,
    state_code INTEGER,
    type TEXT,
    payload JSONB NOT NULL,
    processed BOOLEAN NOT NULL DEFAULT FALSE,
    error_message TEXT,
    received_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_bosta_webhook_logs_tracking ON public.bosta_webhook_logs(tracking_number);

-- 6. UPDATED_AT TRIGGERS
CREATE TRIGGER trg_shopify_orders_updated_at
BEFORE UPDATE ON public.shopify_orders
FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TRIGGER trg_order_items_updated_at
BEFORE UPDATE ON public.order_items
FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TRIGGER trg_bosta_shipments_updated_at
BEFORE UPDATE ON public.bosta_shipments
FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- 7. PER-ORDER PROFIT & LOSS VIEW
CREATE OR REPLACE VIEW public.order_profit_summary
WITH (security_invoker = true) AS
SELECT
    o.id AS order_id,
    o.order_number,
    COALESCE((
        SELECT SUM(t.amount)
        FROM public.order_transactions t
        WHERE t.order_id = o.id
          AND t.direction = 'inflow'
          AND t.source IN ('instapay', 'bosta_cod', 'bosta_flexship', 'manual_adjustment')
          AND t.status IN ('verified', 'settled')
    ), 0)::NUMERIC(14,2) AS total_revenue_collected,
    COALESCE((
        SELECT SUM(t.amount)
        FROM public.order_transactions t
        WHERE t.order_id = o.id
          AND t.direction = 'outflow'
          AND t.source IN ('instapay', 'manual_adjustment')
          AND t.status IN ('verified', 'settled')
    ), 0)::NUMERIC(14,2) AS total_refunds,
    COALESCE((
        SELECT SUM(t.amount)
        FROM public.order_transactions t
        WHERE t.order_id = o.id
          AND t.direction = 'outflow'
          AND t.source = 'bosta_fee'
    ), 0)::NUMERIC(14,2) AS total_logistics_cost,
    COALESCE((
        SELECT SUM(oi.quantity * oi.unit_cost_expense)
        FROM public.order_items oi
        WHERE oi.order_id = o.id
          AND oi.item_status = 'active'
    ), 0)::NUMERIC(14,2) AS active_cogs,
    (
        COALESCE((
            SELECT SUM(t.amount)
            FROM public.order_transactions t
            WHERE t.order_id = o.id
              AND t.direction = 'inflow'
              AND t.source IN ('instapay', 'bosta_cod', 'bosta_flexship', 'manual_adjustment')
              AND t.status IN ('verified', 'settled')
        ), 0)
        - COALESCE((
            SELECT SUM(t.amount)
            FROM public.order_transactions t
            WHERE t.order_id = o.id
              AND t.direction = 'outflow'
              AND t.source IN ('instapay', 'manual_adjustment')
              AND t.status IN ('verified', 'settled')
        ), 0)
        - COALESCE((
            SELECT SUM(t.amount)
            FROM public.order_transactions t
            WHERE t.order_id = o.id
              AND t.direction = 'outflow'
              AND t.source = 'bosta_fee'
        ), 0)
        - COALESCE((
            SELECT SUM(oi.quantity * oi.unit_cost_expense)
            FROM public.order_items oi
            WHERE oi.order_id = o.id
              AND oi.item_status = 'active'
        ), 0)
    )::NUMERIC(14,2) AS net_profit_loss
FROM public.shopify_orders o;

-- 8. FIFO ORDER ITEM DEDUCTION & RETURN DISPOSITION RPCS
CREATE OR REPLACE FUNCTION public.deduct_order_item_fifo(
    p_order_item_id UUID
)
RETURNS NUMERIC(14,4)
LANGUAGE plpgsql
AS $$
DECLARE
    v_item public.order_items%ROWTYPE;
    v_avg_cost NUMERIC(14,4);
BEGIN
    SELECT * INTO v_item
    FROM public.order_items
    WHERE id = p_order_item_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Order item not found';
    END IF;

    IF v_item.is_stock_deducted THEN
        RETURN v_item.unit_cost_expense;
    END IF;

    IF v_item.variant_id IS NULL THEN
        RAISE EXCEPTION 'Cannot deduct stock for an unassigned variant';
    END IF;

    PERFORM public.allocate_stock_fifo(
        v_item.id,
        v_item.variant_id,
        v_item.quantity,
        'SaleShipped',
        'OrderItem',
        v_item.id
    );

    SELECT COALESCE(ROUND(SUM(total_cost) / SUM(quantity), 4), 0)
    INTO v_avg_cost
    FROM public.order_item_stock_allocations
    WHERE order_item_id = v_item.id;

    UPDATE public.order_items
    SET is_stock_deducted = TRUE,
        unit_cost_expense = v_avg_cost
    WHERE id = v_item.id;

    RETURN v_avg_cost;
END;
$$;

CREATE OR REPLACE FUNCTION public.resolve_order_item_return(
    p_order_item_id UUID,
    p_disposition VARCHAR(20),
    p_reason TEXT DEFAULT NULL
)
RETURNS VOID
LANGUAGE plpgsql
AS $$
DECLARE
    v_item public.order_items%ROWTYPE;
    v_alloc RECORD;
    v_pending_count INTEGER;
BEGIN
    IF p_disposition NOT IN ('restocked', 'damaged', 'under_repair') THEN
        RAISE EXCEPTION 'Invalid return disposition: %', p_disposition;
    END IF;

    SELECT * INTO v_item
    FROM public.order_items
    WHERE id = p_order_item_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Order item not found';
    END IF;

    IF v_item.variant_id IS NULL THEN
        RAISE EXCEPTION 'Assign a product variant before resolving return disposition';
    END IF;

    IF v_item.is_stock_deducted THEN
        FOR v_alloc IN
            SELECT stock_layer_id, quantity
            FROM public.order_item_stock_allocations
            WHERE order_item_id = v_item.id
        LOOP
            UPDATE public.stock_layers
            SET remaining_quantity = remaining_quantity + v_alloc.quantity,
                damaged_quantity = damaged_quantity + CASE WHEN p_disposition = 'damaged' THEN v_alloc.quantity ELSE 0 END,
                under_repair_quantity = under_repair_quantity + CASE WHEN p_disposition = 'under_repair' THEN v_alloc.quantity ELSE 0 END
            WHERE id = v_alloc.stock_layer_id;

            UPDATE public.inventory_balances
            SET on_hand_quantity = on_hand_quantity + v_alloc.quantity,
                damaged_quantity = damaged_quantity + CASE WHEN p_disposition = 'damaged' THEN v_alloc.quantity ELSE 0 END,
                under_repair_quantity = under_repair_quantity + CASE WHEN p_disposition = 'under_repair' THEN v_alloc.quantity ELSE 0 END
            WHERE product_variant_id = v_item.variant_id;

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
                v_item.variant_id,
                v_alloc.stock_layer_id,
                CASE
                    WHEN p_disposition = 'restocked' THEN 'InventoryCorrection'
                    WHEN p_disposition = 'damaged' THEN 'MarkedDamaged'
                    ELSE 'MarkedUnderRepair'
                END,
                v_alloc.quantity,
                CASE WHEN p_disposition = 'damaged' THEN v_alloc.quantity ELSE 0 END,
                CASE WHEN p_disposition = 'under_repair' THEN v_alloc.quantity ELSE 0 END,
                'OrderItem',
                v_item.id,
                COALESCE(NULLIF(BTRIM(p_reason), ''), 'Return disposition: ' || p_disposition),
                auth.uid()
            );
        END LOOP;
    END IF;

    UPDATE public.order_items
    SET return_disposition = p_disposition,
        item_status = CASE
            WHEN p_disposition = 'damaged' THEN 'damaged_lost'
            ELSE 'returned_to_stock'
        END,
        unit_cost_expense = 0
    WHERE id = v_item.id;

    SELECT COUNT(*) INTO v_pending_count
    FROM public.order_items
    WHERE order_id = v_item.order_id
      AND return_disposition = 'pending';

    IF v_pending_count = 0 THEN
        UPDATE public.shopify_orders
        SET return_disposition_status = 'resolved'
        WHERE id = v_item.order_id;
    END IF;
END;
$$;

-- -- 9. ROW LEVEL SECURITY & GRANTS
-- ALTER TABLE public.shopify_orders ENABLE ROW LEVEL SECURITY;
-- ALTER TABLE public.order_items ENABLE ROW LEVEL SECURITY;
-- ALTER TABLE public.bosta_shipments ENABLE ROW LEVEL SECURITY;
-- ALTER TABLE public.order_transactions ENABLE ROW LEVEL SECURITY;
-- ALTER TABLE public.bosta_webhook_logs ENABLE ROW LEVEL SECURITY;

DO $$
DECLARE
    tbl TEXT;
BEGIN
    FOREACH tbl IN ARRAY ARRAY[
        'shopify_orders',
        'order_items',
        'bosta_shipments',
        'order_transactions',
        'bosta_webhook_logs'
    ]
    LOOP
        EXECUTE format(
            'CREATE POLICY manager_full_access
             ON public.%I
             FOR ALL
             TO authenticated
             USING ((SELECT auth.jwt() -> ''app_metadata'' ->> ''role'') = ''manager'')
             WITH CHECK ((SELECT auth.jwt() -> ''app_metadata'' ->> ''role'') = ''manager'')',
            tbl
        );
    END LOOP;
END;
$$;

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.shopify_orders TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.order_items TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.bosta_shipments TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.order_transactions TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.bosta_webhook_logs TO authenticated;
GRANT SELECT ON public.order_profit_summary TO authenticated;

GRANT EXECUTE ON FUNCTION public.deduct_order_item_fifo(UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION public.resolve_order_item_return(UUID, VARCHAR, TEXT) TO authenticated;
