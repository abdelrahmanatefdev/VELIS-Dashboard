-- Sales and financial foundation.
-- Migration 006 is already deployed; extend it additively to preserve existing data.

-- 1. Extend the existing master order/sale record.
ALTER TABLE public.shopify_orders
    ADD COLUMN IF NOT EXISTS order_source TEXT NOT NULL DEFAULT 'bosta',
    ADD COLUMN IF NOT EXISTS sale_status TEXT NOT NULL DEFAULT 'not_recognized',
    ADD COLUMN IF NOT EXISTS sale_recognized_at TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS created_by UUID REFERENCES auth.users(id) ON DELETE SET NULL;

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'shopify_orders_order_source_check'
    ) THEN
        ALTER TABLE public.shopify_orders
            ADD CONSTRAINT shopify_orders_order_source_check
            CHECK (order_source IN ('bosta', 'direct', 'shopify'));
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'shopify_orders_sale_status_check'
    ) THEN
        ALTER TABLE public.shopify_orders
            ADD CONSTRAINT shopify_orders_sale_status_check
            CHECK (sale_status IN (
                'not_recognized', 'recognized', 'partially_returned', 'fully_returned'
            ));
    END IF;
END;
$$;

CREATE INDEX IF NOT EXISTS idx_shopify_orders_sale_status
    ON public.shopify_orders(sale_status, sale_recognized_at);

-- 2. Extend the existing per-order financial event ledger.
ALTER TABLE public.order_transactions
    ALTER COLUMN order_id DROP NOT NULL,
    ADD COLUMN IF NOT EXISTS transaction_type TEXT,
    ADD COLUMN IF NOT EXISTS related_transaction_id UUID
        REFERENCES public.order_transactions(id) ON DELETE SET NULL,
    ADD COLUMN IF NOT EXISTS recognized_at TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS created_by UUID REFERENCES auth.users(id) ON DELETE SET NULL;

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'order_transactions_type_check'
    ) THEN
        ALTER TABLE public.order_transactions
            ADD CONSTRAINT order_transactions_type_check
            CHECK (transaction_type IS NULL OR transaction_type IN (
                'sale_revenue', 'shipping_income', 'shipping_expense',
                'other_expense', 'refund', 'adjustment'
            ));
    END IF;
END;
$$;

CREATE INDEX IF NOT EXISTS idx_order_transactions_type_recognized
    ON public.order_transactions(transaction_type, recognized_at);
CREATE INDEX IF NOT EXISTS idx_order_transactions_related
    ON public.order_transactions(related_transaction_id)
    WHERE related_transaction_id IS NOT NULL;

-- 3. Accounts hold money; balances are derived from opening balances and movements.
CREATE TABLE IF NOT EXISTS public.financial_accounts (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name TEXT NOT NULL,
    account_type TEXT NOT NULL
        CHECK (account_type IN ('cash', 'bank', 'wallet', 'other')),
    opening_balance NUMERIC(12,2) NOT NULL DEFAULT 0,
    opening_balance_at TIMESTAMPTZ,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT financial_accounts_name_unique UNIQUE (name)
);

-- 4. Manually entered business expenses and editable expense categories.
CREATE TABLE IF NOT EXISTS public.expense_categories (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name TEXT NOT NULL UNIQUE,
    description TEXT,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.business_expenses (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    category_id UUID NOT NULL
        REFERENCES public.expense_categories(id) ON DELETE RESTRICT,
    description TEXT NOT NULL,
    amount NUMERIC(12,2) NOT NULL CHECK (amount > 0),
    expense_date DATE NOT NULL DEFAULT CURRENT_DATE,
    status TEXT NOT NULL DEFAULT 'draft'
        CHECK (status IN ('draft', 'confirmed', 'cancelled')),
    order_transaction_id UUID
        REFERENCES public.order_transactions(id) ON DELETE SET NULL,
    created_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
    confirmed_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.order_transactions
    ADD COLUMN IF NOT EXISTS business_expense_id UUID
        REFERENCES public.business_expenses(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_business_expenses_status_date
    ON public.business_expenses(status, expense_date);
CREATE INDEX IF NOT EXISTS idx_business_expenses_category
    ON public.business_expenses(category_id);

-- 5. Actual cash movements are separate from earned/incurred financial events.
CREATE TABLE IF NOT EXISTS public.financial_movements (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    financial_account_id UUID NOT NULL
        REFERENCES public.financial_accounts(id) ON DELETE RESTRICT,
    movement_type TEXT NOT NULL
        CHECK (movement_type IN (
            'inflow', 'outflow', 'transfer_in', 'transfer_out', 'opening_balance'
        )),
    amount NUMERIC(12,2) NOT NULL CHECK (amount > 0),
    order_transaction_id UUID
        REFERENCES public.order_transactions(id) ON DELETE SET NULL,
    business_expense_id UUID
        REFERENCES public.business_expenses(id) ON DELETE SET NULL,
    transfer_group_id UUID,
    reference_number TEXT,
    description TEXT,
    occurred_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    created_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT financial_movement_transfer_group_check CHECK (
        (movement_type IN ('transfer_in', 'transfer_out') AND transfer_group_id IS NOT NULL)
        OR (movement_type NOT IN ('transfer_in', 'transfer_out'))
    )
);

CREATE INDEX IF NOT EXISTS idx_financial_movements_account_date
    ON public.financial_movements(financial_account_id, occurred_at);
CREATE INDEX IF NOT EXISTS idx_financial_movements_order_transaction
    ON public.financial_movements(order_transaction_id)
    WHERE order_transaction_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_financial_movements_expense
    ON public.financial_movements(business_expense_id)
    WHERE business_expense_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_financial_movements_transfer
    ON public.financial_movements(transfer_group_id)
    WHERE transfer_group_id IS NOT NULL;

CREATE TRIGGER trg_business_expenses_updated_at
BEFORE UPDATE ON public.business_expenses
FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- Keep the same manager-only access model used by Migration 006.
ALTER TABLE public.financial_accounts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.expense_categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.business_expenses ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.financial_movements ENABLE ROW LEVEL SECURITY;

DO $$
DECLARE
    tbl TEXT;
BEGIN
    FOREACH tbl IN ARRAY ARRAY[
        'financial_accounts',
        'expense_categories',
        'business_expenses',
        'financial_movements'
    ]
    LOOP
        EXECUTE format(
            'CREATE POLICY manager_full_access ON public.%I FOR ALL TO authenticated
             USING ((SELECT auth.jwt() -> ''app_metadata'' ->> ''role'') = ''manager'')
             WITH CHECK ((SELECT auth.jwt() -> ''app_metadata'' ->> ''role'') = ''manager'')',
            tbl
        );
    END LOOP;
END;
$$;

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE
    public.financial_accounts,
    public.expense_categories,
    public.business_expenses,
    public.financial_movements
TO authenticated;
