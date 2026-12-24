-- Keep the stock batch's linked cashbook movement aligned with the latest
-- production costs and additional expenses after the batch is confirmed.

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
    SELECT *
    INTO v_batch
    FROM public.stock_batches
    WHERE id = p_batch_id;

    IF NOT FOUND OR v_batch.status <> 'Confirmed' THEN
        RETURN;
    END IF;

    SELECT total_batch_cost
    INTO v_total_cost
    FROM public.calculate_batch_cost_summary(p_batch_id);

    IF COALESCE(v_total_cost, 0) <= 0 THEN
        DELETE FROM public.financial_movements
        WHERE stock_batch_id = p_batch_id;
        RETURN;
    END IF;

    SELECT id INTO v_account_id
    FROM public.financial_accounts
    WHERE name = 'InstaPay';

    SELECT id INTO v_category_id
    FROM public.financial_categories
    WHERE name = 'Stock and production costs';

    IF v_account_id IS NULL OR v_category_id IS NULL THEN
        RAISE EXCEPTION 'InstaPay account or stock cost category is missing';
    END IF;

    INSERT INTO public.financial_movements (
        financial_account_id,
        movement_type,
        amount,
        financial_category_id,
        stock_batch_id,
        reference_number,
        description,
        occurred_at,
        created_by
    ) VALUES (
        v_account_id,
        'outflow',
        v_total_cost,
        v_category_id,
        v_batch.id,
        'stock-batch-' || v_batch.batch_number,
        'Stock batch confirmed: ' || v_batch.batch_number,
        COALESCE(v_batch.received_date::TIMESTAMPTZ, NOW()),
        auth.uid()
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

CREATE OR REPLACE FUNCTION public.sync_batch_financial_movement_after_cost_change()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
DECLARE
    v_batch_id UUID;
BEGIN
    IF TG_OP = 'DELETE' THEN
        v_batch_id := OLD.stock_batch_id;
        PERFORM public.sync_confirmed_batch_financial_movement(v_batch_id);
        RETURN OLD;
    ELSIF TG_OP = 'UPDATE' THEN
        PERFORM public.sync_confirmed_batch_financial_movement(OLD.stock_batch_id);
        IF NEW.stock_batch_id IS DISTINCT FROM OLD.stock_batch_id THEN
            PERFORM public.sync_confirmed_batch_financial_movement(NEW.stock_batch_id);
        END IF;
        RETURN NEW;
    ELSE
        v_batch_id := NEW.stock_batch_id;
        PERFORM public.sync_confirmed_batch_financial_movement(v_batch_id);
        RETURN NEW;
    END IF;
END;
$$;

DROP TRIGGER IF EXISTS trg_sync_stock_batch_cost_financial_movement
    ON public.stock_batch_costs;
CREATE TRIGGER trg_sync_stock_batch_cost_financial_movement
AFTER INSERT OR UPDATE OR DELETE ON public.stock_batch_costs
FOR EACH ROW
EXECUTE FUNCTION public.sync_batch_financial_movement_after_cost_change();

DROP TRIGGER IF EXISTS trg_sync_stock_batch_expense_financial_movement
    ON public.stock_batch_expenses;
CREATE TRIGGER trg_sync_stock_batch_expense_financial_movement
AFTER INSERT OR UPDATE OR DELETE ON public.stock_batch_expenses
FOR EACH ROW
EXECUTE FUNCTION public.sync_batch_financial_movement_after_cost_change();

-- Bring existing confirmed batches in line with their current cost totals.
DO $$
DECLARE
    v_batch_id UUID;
BEGIN
    FOR v_batch_id IN
        SELECT id
        FROM public.stock_batches
        WHERE status = 'Confirmed'
    LOOP
        PERFORM public.sync_confirmed_batch_financial_movement(v_batch_id);
    END LOOP;
END;
$$;
