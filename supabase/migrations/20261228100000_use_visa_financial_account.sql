-- Use the renamed Visa account in all automatic money posting functions.
-- Keep Cash present for the account pages and cashbook.
INSERT INTO public.financial_accounts (name, account_type)
VALUES ('Cash', 'cash')
ON CONFLICT (name) DO NOTHING;

UPDATE public.financial_categories
SET name = 'Visa to Bosta Wallet'
WHERE name = 'InstaPay to Bosta Wallet';

UPDATE public.financial_categories
SET name = 'Bosta Wallet to Visa'
WHERE name = 'Bosta Wallet to InstaPay';

CREATE OR REPLACE FUNCTION public.sync_order_transaction_to_financial_movement()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
DECLARE
    v_account_id UUID;
    v_category_id UUID;
    v_movement_type TEXT;
    v_is_bosta BOOLEAN;
BEGIN
    v_is_bosta := NEW.source IN ('bosta_cod', 'bosta_flexship', 'bosta_fee');

    IF (v_is_bosta AND NEW.status <> 'settled')
       OR (NOT v_is_bosta AND NEW.status = 'pending') THEN
        DELETE FROM public.financial_movements
        WHERE order_transaction_id = NEW.id;
        RETURN NEW;
    END IF;

    IF TG_OP = 'UPDATE' THEN
        IF OLD.status = NEW.status
           AND OLD.amount = NEW.amount
           AND OLD.direction = NEW.direction
           AND OLD.source = NEW.source
           AND OLD.reference_number IS NOT DISTINCT FROM NEW.reference_number
           AND OLD.notes IS NOT DISTINCT FROM NEW.notes
           AND OLD.occurred_at = NEW.occurred_at THEN
            RETURN NEW;
        END IF;
    END IF;

    SELECT id INTO v_account_id
    FROM public.financial_accounts
    WHERE name = CASE WHEN v_is_bosta THEN 'Bosta Wallet' ELSE 'Visa' END;

    IF v_account_id IS NULL THEN
        RAISE EXCEPTION 'Required financial account is missing for order transaction';
    END IF;

    SELECT id INTO v_category_id
    FROM public.financial_categories
    WHERE name = CASE
        WHEN NEW.source = 'bosta_fee' THEN 'Bosta shipping fees'
        WHEN NEW.source = 'bosta_flexship' THEN 'FlexShip collection'
        WHEN NEW.source = 'instapay' THEN 'Order payment'
        WHEN NEW.source = 'manual_adjustment' THEN 'Order adjustment'
        ELSE 'Order collection'
    END;

    v_movement_type := CASE NEW.direction
        WHEN 'inflow' THEN 'inflow'
        ELSE 'outflow'
    END;

    INSERT INTO public.financial_movements (
        financial_account_id, movement_type, amount, order_transaction_id,
        financial_category_id, reference_number, description, occurred_at, created_by
    ) VALUES (
        v_account_id, v_movement_type, NEW.amount, NEW.id, v_category_id,
        NEW.reference_number, COALESCE(NEW.notes, 'Order ledger transaction'),
        NEW.occurred_at, NEW.created_by
    )
    ON CONFLICT (order_transaction_id) WHERE order_transaction_id IS NOT NULL
    DO UPDATE SET
        financial_account_id = EXCLUDED.financial_account_id,
        movement_type = EXCLUDED.movement_type,
        amount = EXCLUDED.amount,
        financial_category_id = EXCLUDED.financial_category_id,
        reference_number = EXCLUDED.reference_number,
        description = EXCLUDED.description,
        occurred_at = EXCLUDED.occurred_at;

    RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.record_confirmed_batch_financial_movement()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
DECLARE
    v_total_cost NUMERIC(14,2);
    v_account_id UUID;
    v_category_id UUID;
BEGIN
    IF OLD.status IS DISTINCT FROM 'Confirmed' AND NEW.status = 'Confirmed' THEN
        SELECT total_batch_cost INTO v_total_cost
        FROM public.calculate_batch_cost_summary(NEW.id);

        IF COALESCE(v_total_cost, 0) > 0 THEN
            SELECT id INTO v_account_id FROM public.financial_accounts WHERE name = 'Visa';
            SELECT id INTO v_category_id FROM public.financial_categories
                WHERE name = 'Stock and production costs';
            IF v_account_id IS NULL OR v_category_id IS NULL THEN
                RAISE EXCEPTION 'Visa account or stock cost category is missing';
            END IF;

            INSERT INTO public.financial_movements (
                financial_account_id, movement_type, amount, financial_category_id,
                stock_batch_id, reference_number, description, occurred_at, created_by
            ) VALUES (
                v_account_id, 'outflow', v_total_cost, v_category_id, NEW.id,
                'stock-batch-' || NEW.batch_number,
                'Stock batch confirmed: ' || NEW.batch_number,
                COALESCE(NEW.received_date::TIMESTAMPTZ, NOW()), auth.uid()
            )
            ON CONFLICT (stock_batch_id) WHERE stock_batch_id IS NOT NULL
            DO UPDATE SET amount = EXCLUDED.amount,
                financial_account_id = EXCLUDED.financial_account_id,
                financial_category_id = EXCLUDED.financial_category_id,
                description = EXCLUDED.description,
                occurred_at = EXCLUDED.occurred_at;
        END IF;
    END IF;
    RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.sync_confirmed_batch_financial_movement(
    p_batch_id UUID
)
RETURNS VOID
LANGUAGE plpgsql
AS $$
DECLARE
    v_batch public.stock_batches%ROWTYPE;
    v_total_cost NUMERIC(14,2);
    v_account_id UUID;
    v_category_id UUID;
BEGIN
    SELECT * INTO v_batch
    FROM public.stock_batches
    WHERE id = p_batch_id;

    IF NOT FOUND OR v_batch.status <> 'Confirmed' THEN
        RETURN;
    END IF;

    SELECT total_batch_cost INTO v_total_cost
    FROM public.calculate_batch_cost_summary(p_batch_id);

    IF COALESCE(v_total_cost, 0) <= 0 THEN
        DELETE FROM public.financial_movements
        WHERE stock_batch_id = p_batch_id;
        RETURN;
    END IF;

    SELECT id INTO v_account_id
    FROM public.financial_accounts
    WHERE name = 'Visa';
    SELECT id INTO v_category_id
    FROM public.financial_categories
    WHERE name = 'Stock and production costs';

    IF v_account_id IS NULL OR v_category_id IS NULL THEN
        RAISE EXCEPTION 'Visa account or stock cost category is missing';
    END IF;

    INSERT INTO public.financial_movements (
        financial_account_id, movement_type, amount, financial_category_id,
        stock_batch_id, reference_number, description, occurred_at, created_by
    ) VALUES (
        v_account_id, 'outflow', v_total_cost, v_category_id, v_batch.id,
        'stock-batch-' || v_batch.batch_number,
        'Stock batch confirmed: ' || v_batch.batch_number,
        COALESCE(v_batch.received_date::TIMESTAMPTZ, NOW()), auth.uid()
    )
    ON CONFLICT (stock_batch_id) WHERE stock_batch_id IS NOT NULL
    DO UPDATE SET
        financial_account_id = EXCLUDED.financial_account_id,
        movement_type = EXCLUDED.movement_type,
        amount = EXCLUDED.amount,
        financial_category_id = EXCLUDED.financial_category_id,
        reference_number = EXCLUDED.reference_number,
        description = EXCLUDED.description;
END;
$$;
