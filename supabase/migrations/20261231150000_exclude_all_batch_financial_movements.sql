-- =========================================================
-- MIGRATION: EXCLUDE ALL STOCK BATCH COSTS & EXPENSES
-- FROM VELIS ACCOUNT (financial_movements)
-- Batches remain recorded only in stock_batches / stock_batch_costs /
-- stock_batch_expenses and FIFO stock_layers.
-- =========================================================

-- 1. Drop any financial-movement triggers on stock_batches,
--    stock_batch_costs, and stock_batch_expenses.
DO $$
DECLARE
    v_table TEXT;
    v_trigger RECORD;
    v_definition TEXT;
BEGIN
    FOREACH v_table IN ARRAY ARRAY[
        'public.stock_batches',
        'public.stock_batch_costs',
        'public.stock_batch_expenses'
    ]
    LOOP
        FOR v_trigger IN
            SELECT t.tgname, p.oid AS function_oid, p.proname
            FROM pg_trigger t
            JOIN pg_proc p ON p.oid = t.tgfoid
            WHERE t.tgrelid = v_table::REGCLASS
              AND NOT t.tgisinternal
        LOOP
            v_definition := pg_get_functiondef(v_trigger.function_oid);
            IF v_trigger.proname ILIKE '%financial%movement%'
               OR v_definition ILIKE '%sync_confirmed_batch_financial_movement%'
               OR v_definition ILIKE '%INSERT INTO public.financial_movements%'
               OR v_definition ILIKE '%INSERT INTO financial_movements%' THEN
                EXECUTE FORMAT('DROP TRIGGER IF EXISTS %I ON %s', v_trigger.tgname, v_table);
            END IF;
        END LOOP;
    END LOOP;
END;
$$;

-- 2. Replace helper functions so any direct/legacy calls are safe no-ops.
CREATE OR REPLACE FUNCTION public.sync_confirmed_batch_financial_movement(
    p_batch_id UUID
)
RETURNS VOID
LANGUAGE plpgsql
AS $$
BEGIN
    DELETE FROM public.financial_movements
    WHERE stock_batch_id = p_batch_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.record_confirmed_batch_financial_movement()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
    RETURN NEW;
END;
$$;

-- 3. Remove all existing stock-batch-linked financial movements from Velis Account.
DELETE FROM public.financial_movements
WHERE stock_batch_id IS NOT NULL;
