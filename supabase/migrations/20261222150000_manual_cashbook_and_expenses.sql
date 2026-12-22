-- Manual cashbook entries, transfers and business expenses.
INSERT INTO public.expense_categories(name)
SELECT name FROM public.financial_categories WHERE accounting_treatment = 'operating_expense'
ON CONFLICT (name) DO NOTHING;

CREATE UNIQUE INDEX IF NOT EXISTS uq_financial_movement_expense_payment
    ON public.financial_movements(business_expense_id) WHERE business_expense_id IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS uq_financial_transfer_side
    ON public.financial_movements(transfer_group_id, movement_type) WHERE transfer_group_id IS NOT NULL;

CREATE OR REPLACE FUNCTION public.record_manual_financial_movement(
    p_id UUID, p_account_id UUID, p_category_id UUID, p_direction TEXT,
    p_amount NUMERIC, p_occurred_at TIMESTAMPTZ, p_description TEXT, p_reference TEXT DEFAULT NULL
) RETURNS UUID LANGUAGE plpgsql AS $$
DECLARE v_category public.financial_categories%ROWTYPE; v_expense_category UUID; v_expense UUID;
BEGIN
    IF p_amount <= 0 OR p_direction NOT IN ('inflow', 'outflow') OR NULLIF(BTRIM(p_description), '') IS NULL THEN
        RAISE EXCEPTION 'Amount, direction and description are required';
    END IF;
    IF NOT EXISTS (SELECT 1 FROM public.financial_accounts WHERE id = p_account_id AND is_active) THEN
        RAISE EXCEPTION 'Financial account is unavailable';
    END IF;
    SELECT * INTO v_category FROM public.financial_categories WHERE id = p_category_id AND is_active;
    IF NOT FOUND OR v_category.direction NOT IN (p_direction, 'both') OR v_category.accounting_treatment = 'transfer' THEN
        RAISE EXCEPTION 'Select a category matching the direction';
    END IF;
    IF v_category.accounting_treatment = 'operating_expense' THEN
        INSERT INTO public.expense_categories(name) VALUES (v_category.name) ON CONFLICT (name) DO NOTHING;
        SELECT id INTO v_expense_category FROM public.expense_categories WHERE name = v_category.name;
        INSERT INTO public.business_expenses(category_id, description, amount, expense_date, status, confirmed_at, created_by)
        VALUES (v_expense_category, p_description, p_amount, p_occurred_at::date, 'confirmed', NOW(), auth.uid())
        RETURNING id INTO v_expense;
    END IF;
    INSERT INTO public.financial_movements(id, financial_account_id, financial_category_id, movement_type,
        amount, occurred_at, description, reference_number, business_expense_id, created_by)
    VALUES (p_id, p_account_id, p_category_id, p_direction, p_amount, p_occurred_at,
        p_description, p_reference, v_expense, auth.uid());
    RETURN p_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.transfer_financial_funds(
    p_id UUID, p_from UUID, p_to UUID, p_amount NUMERIC, p_occurred_at TIMESTAMPTZ,
    p_description TEXT, p_reference TEXT DEFAULT NULL
) RETURNS UUID LANGUAGE plpgsql AS $$
DECLARE v_category UUID;
BEGIN
    IF p_from = p_to OR p_amount <= 0 THEN RAISE EXCEPTION 'Select different accounts and a positive amount'; END IF;
    IF (SELECT COUNT(*) FROM public.financial_accounts WHERE id IN (p_from, p_to) AND is_active) <> 2 THEN
        RAISE EXCEPTION 'Both accounts must be active';
    END IF;
    INSERT INTO public.financial_categories(name, direction, accounting_treatment)
    VALUES ('Internal transfer', 'both', 'transfer') ON CONFLICT (name) DO NOTHING;
    SELECT id INTO v_category FROM public.financial_categories WHERE name = 'Internal transfer';
    INSERT INTO public.financial_movements(financial_account_id, financial_category_id, movement_type,
        amount, transfer_group_id, occurred_at, description, reference_number, created_by)
    VALUES (p_from, v_category, 'transfer_out', p_amount, p_id, p_occurred_at, p_description, p_reference, auth.uid()),
           (p_to, v_category, 'transfer_in', p_amount, p_id, p_occurred_at, p_description, p_reference, auth.uid());
    RETURN p_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.manage_business_expense(
    p_id UUID, p_action TEXT, p_category_id UUID DEFAULT NULL, p_description TEXT DEFAULT NULL,
    p_amount NUMERIC DEFAULT NULL, p_date DATE DEFAULT NULL, p_account_id UUID DEFAULT NULL,
    p_paid_at TIMESTAMPTZ DEFAULT NULL, p_reference TEXT DEFAULT NULL
) RETURNS UUID LANGUAGE plpgsql AS $$
DECLARE v_expense public.business_expenses%ROWTYPE; v_category_name TEXT; v_fin_category UUID;
BEGIN
    IF p_action = 'create' THEN
        IF p_amount IS NULL OR p_amount <= 0 OR NULLIF(BTRIM(p_description), '') IS NULL
           OR NOT EXISTS (SELECT 1 FROM public.expense_categories WHERE id = p_category_id AND is_active) THEN
            RAISE EXCEPTION 'A category, description and positive amount are required';
        END IF;
        INSERT INTO public.business_expenses(id, category_id, description, amount, expense_date, created_by)
        VALUES (p_id, p_category_id, p_description, p_amount, COALESCE(p_date, CURRENT_DATE), auth.uid());
        RETURN p_id;
    END IF;
    SELECT * INTO v_expense FROM public.business_expenses WHERE id = p_id FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'Expense not found'; END IF;
    IF p_action = 'update' AND v_expense.status = 'draft' THEN
        IF p_amount IS NULL OR p_amount <= 0 OR NULLIF(BTRIM(p_description), '') IS NULL OR p_date IS NULL
           OR NOT EXISTS (SELECT 1 FROM public.expense_categories WHERE id = p_category_id AND is_active) THEN
            RAISE EXCEPTION 'A category, date, description and positive amount are required';
        END IF;
        UPDATE public.business_expenses SET category_id = p_category_id, description = p_description,
            amount = p_amount, expense_date = p_date WHERE id = p_id;
    ELSIF p_action = 'confirm' AND v_expense.status = 'draft' THEN
        UPDATE public.business_expenses SET status = 'confirmed', confirmed_at = NOW() WHERE id = p_id;
    ELSIF p_action = 'cancel' AND v_expense.status IN ('draft', 'confirmed') THEN
        IF EXISTS (SELECT 1 FROM public.financial_movements WHERE business_expense_id = p_id) THEN
            RAISE EXCEPTION 'A paid expense cannot be cancelled';
        END IF;
        UPDATE public.business_expenses SET status = 'cancelled' WHERE id = p_id;
    ELSIF p_action = 'pay' AND v_expense.status = 'confirmed' THEN
        IF EXISTS (SELECT 1 FROM public.financial_movements WHERE business_expense_id = p_id) THEN
            RAISE EXCEPTION 'Expense is already paid';
        END IF;
        IF NOT EXISTS (SELECT 1 FROM public.financial_accounts WHERE id = p_account_id AND is_active) THEN
            RAISE EXCEPTION 'Select an active payment account';
        END IF;
        SELECT name INTO v_category_name FROM public.expense_categories WHERE id = v_expense.category_id;
        INSERT INTO public.financial_categories(name, direction, accounting_treatment)
        VALUES (v_category_name, 'outflow', 'operating_expense') ON CONFLICT (name) DO NOTHING;
        SELECT id INTO v_fin_category FROM public.financial_categories WHERE name = v_category_name;
        INSERT INTO public.financial_movements(financial_account_id, financial_category_id, movement_type, amount,
            business_expense_id, description, occurred_at, reference_number, created_by)
        VALUES (p_account_id, v_fin_category, 'outflow', v_expense.amount, p_id, v_expense.description,
            COALESCE(p_paid_at, NOW()), p_reference, auth.uid());
    ELSE
        RAISE EXCEPTION 'This expense action is unavailable';
    END IF;
    RETURN p_id;
END;
$$;

GRANT EXECUTE ON FUNCTION public.record_manual_financial_movement(UUID, UUID, UUID, TEXT, NUMERIC, TIMESTAMPTZ, TEXT, TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.transfer_financial_funds(UUID, UUID, UUID, NUMERIC, TIMESTAMPTZ, TEXT, TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.manage_business_expense(UUID, TEXT, UUID, TEXT, NUMERIC, DATE, UUID, TIMESTAMPTZ, TEXT) TO authenticated;
