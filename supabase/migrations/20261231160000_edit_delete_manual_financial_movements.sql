-- =========================================================
-- MIGRATION: EDIT & DELETE MANUAL FINANCIAL MOVEMENTS
-- =========================================================

CREATE OR REPLACE FUNCTION public.update_manual_financial_movement(
    p_id UUID,
    p_account_id UUID,
    p_category_id UUID,
    p_direction TEXT,
    p_amount NUMERIC,
    p_occurred_at TIMESTAMPTZ,
    p_description TEXT,
    p_reference TEXT DEFAULT NULL
)
RETURNS UUID
LANGUAGE plpgsql
AS $$
DECLARE
    v_existing public.financial_movements%ROWTYPE;
    v_category public.financial_categories%ROWTYPE;
    v_expense_category UUID;
    v_expense_id UUID;
BEGIN
    SELECT * INTO v_existing
    FROM public.financial_movements
    WHERE id = p_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Transaction not found';
    END IF;

    IF v_existing.order_transaction_id IS NOT NULL
       OR v_existing.stock_batch_id IS NOT NULL
       OR v_existing.transfer_group_id IS NOT NULL
       OR v_existing.movement_type NOT IN ('inflow', 'outflow') THEN
        RAISE EXCEPTION 'Only manually entered transactions can be edited';
    END IF;

    IF p_amount <= 0 OR p_direction NOT IN ('inflow', 'outflow') OR NULLIF(BTRIM(p_description), '') IS NULL THEN
        RAISE EXCEPTION 'Amount, direction and description are required';
    END IF;

    IF NOT EXISTS (SELECT 1 FROM public.financial_accounts WHERE id = p_account_id AND is_active) THEN
        RAISE EXCEPTION 'Financial account is unavailable';
    END IF;

    SELECT * INTO v_category
    FROM public.financial_categories
    WHERE id = p_category_id AND is_active;

    IF NOT FOUND OR v_category.direction NOT IN (p_direction, 'both') OR v_category.accounting_treatment = 'transfer' THEN
        RAISE EXCEPTION 'Select a category matching the direction';
    END IF;

    v_expense_id := v_existing.business_expense_id;

    IF v_category.accounting_treatment = 'operating_expense' THEN
        INSERT INTO public.expense_categories(name)
        VALUES (v_category.name)
        ON CONFLICT (name) DO NOTHING;

        SELECT id INTO v_expense_category
        FROM public.expense_categories
        WHERE name = v_category.name;

        IF v_expense_id IS NOT NULL THEN
            UPDATE public.business_expenses
            SET category_id = v_expense_category,
                description = p_description,
                amount = p_amount,
                expense_date = p_occurred_at::date
            WHERE id = v_expense_id;
        ELSE
            INSERT INTO public.business_expenses(category_id, description, amount, expense_date, status, confirmed_at, created_by)
            VALUES (v_expense_category, p_description, p_amount, p_occurred_at::date, 'confirmed', NOW(), auth.uid())
            RETURNING id INTO v_expense_id;
        END IF;
    ELSIF v_expense_id IS NOT NULL THEN
        UPDATE public.financial_movements
        SET business_expense_id = NULL
        WHERE id = p_id;

        DELETE FROM public.business_expenses
        WHERE id = v_expense_id;

        v_expense_id := NULL;
    END IF;

    UPDATE public.financial_movements
    SET financial_account_id = p_account_id,
        financial_category_id = p_category_id,
        movement_type = p_direction,
        amount = p_amount,
        occurred_at = p_occurred_at,
        description = p_description,
        reference_number = p_reference,
        business_expense_id = v_expense_id
    WHERE id = p_id;

    RETURN p_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.delete_manual_financial_movement(
    p_id UUID
)
RETURNS UUID
LANGUAGE plpgsql
AS $$
DECLARE
    v_existing public.financial_movements%ROWTYPE;
BEGIN
    SELECT * INTO v_existing
    FROM public.financial_movements
    WHERE id = p_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Transaction not found';
    END IF;

    IF v_existing.order_transaction_id IS NOT NULL
       OR v_existing.stock_batch_id IS NOT NULL
       OR v_existing.transfer_group_id IS NOT NULL
       OR v_existing.movement_type NOT IN ('inflow', 'outflow') THEN
        RAISE EXCEPTION 'Only manually entered transactions can be deleted';
    END IF;

    DELETE FROM public.financial_movements
    WHERE id = p_id;

    IF v_existing.business_expense_id IS NOT NULL THEN
        DELETE FROM public.business_expenses
        WHERE id = v_existing.business_expense_id;
    END IF;

    RETURN p_id;
END;
$$;

GRANT EXECUTE ON FUNCTION public.update_manual_financial_movement(UUID, UUID, UUID, TEXT, NUMERIC, TIMESTAMPTZ, TEXT, TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.delete_manual_financial_movement(UUID) TO authenticated;
