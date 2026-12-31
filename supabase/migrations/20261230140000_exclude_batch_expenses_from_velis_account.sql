-- Stock batch expenses remain part of batch costing and FIFO unit costs,
-- but are no longer posted as cashbook transactions to the Velis Account.

CREATE OR REPLACE FUNCTION public.sync_confirmed_batch_financial_movement(
    p_batch_id UUID
)
RETURNS VOID
LANGUAGE plpgsql
AS $$
DECLARE
    v_batch public.stock_batches%ROWTYPE;
    v_production_cost NUMERIC(14,2);
    v_account_id UUID;
    v_category_id UUID;
BEGIN
    SELECT * INTO v_batch
    FROM public.stock_batches
    WHERE id = p_batch_id;

    IF NOT FOUND OR v_batch.status <> 'Confirmed' THEN
        RETURN;
    END IF;

    SELECT total_production_cost INTO v_production_cost
    FROM public.calculate_batch_cost_summary(p_batch_id);

    IF COALESCE(v_production_cost, 0) <= 0 THEN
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
        v_account_id, 'outflow', v_production_cost, v_category_id, v_batch.id,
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
        description = EXCLUDED.description,
        occurred_at = EXCLUDED.occurred_at;
END;
$$;

-- Confirmation posts production costs only; batch expenses stay out of the cash ledger.
CREATE OR REPLACE FUNCTION public.record_confirmed_batch_financial_movement()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
    IF OLD.status IS DISTINCT FROM 'Confirmed' AND NEW.status = 'Confirmed' THEN
        PERFORM public.sync_confirmed_batch_financial_movement(NEW.id);
    END IF;
    RETURN NEW;
END;
$$;

-- Keep cost changes in sync. Expense changes still recalculate FIFO costs through
-- the production functions but no longer alter Velis Account movements.
DROP TRIGGER IF EXISTS trg_sync_stock_batch_expense_financial_movement
    ON public.stock_batch_expenses;

-- Correct existing confirmed-batch ledger amounts to exclude stock batch expenses.
DO $$
DECLARE
    v_batch_id UUID;
BEGIN
    FOR v_batch_id IN
        SELECT id FROM public.stock_batches WHERE status = 'Confirmed'
    LOOP
        PERFORM public.sync_confirmed_batch_financial_movement(v_batch_id);
    END LOOP;
END;
$$;
