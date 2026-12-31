-- Harden the batch expense cashbook rule and repair confirmed batch amounts.

CREATE OR REPLACE FUNCTION public.sync_confirmed_batch_financial_movement(p_batch_id UUID)
RETURNS VOID
LANGUAGE plpgsql
AS $$
DECLARE
    v_batch public.stock_batches%ROWTYPE;
    v_production_cost NUMERIC(14,2);
    v_account_id UUID;
    v_category_id UUID;
BEGIN
    SELECT * INTO v_batch FROM public.stock_batches WHERE id = p_batch_id;
    IF NOT FOUND OR v_batch.status <> 'Confirmed' THEN RETURN; END IF;

    SELECT total_production_cost INTO v_production_cost
    FROM public.calculate_batch_cost_summary(p_batch_id);

    IF COALESCE(v_production_cost, 0) <= 0 THEN
        DELETE FROM public.financial_movements WHERE stock_batch_id = p_batch_id;
        RETURN;
    END IF;

    SELECT id INTO v_account_id FROM public.financial_accounts WHERE name = 'Visa';
    SELECT id INTO v_category_id FROM public.financial_categories WHERE name = 'Stock and production costs';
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

-- Remove any old financial posting trigger attached to stock_batch_expenses,
-- regardless of its trigger name. Keep timestamp and other non-ledger triggers.
DO $$
DECLARE
    v_trigger RECORD;
    v_definition TEXT;
BEGIN
    FOR v_trigger IN
        SELECT t.tgname, p.oid AS function_oid, p.proname
        FROM pg_trigger t
        JOIN pg_proc p ON p.oid = t.tgfoid
        WHERE t.tgrelid = 'public.stock_batch_expenses'::REGCLASS
          AND NOT t.tgisinternal
    LOOP
        v_definition := pg_get_functiondef(v_trigger.function_oid);
        IF v_trigger.proname ILIKE '%financial%movement%'
           OR v_definition ILIKE '%sync_confirmed_batch_financial_movement%'
           OR v_definition ILIKE '%INSERT INTO public.financial_movements%'
           OR v_definition ILIKE '%INSERT INTO financial_movements%' THEN
            EXECUTE FORMAT('DROP TRIGGER %I ON public.stock_batch_expenses', v_trigger.tgname);
        END IF;
    END LOOP;
END;
$$;

-- Recalculate existing confirmed-batch transactions from production costs only.
DO $$
DECLARE
    v_batch_id UUID;
BEGIN
    FOR v_batch_id IN SELECT id FROM public.stock_batches WHERE status = 'Confirmed' LOOP
        PERFORM public.sync_confirmed_batch_financial_movement(v_batch_id);
    END LOOP;
END;
$$;
