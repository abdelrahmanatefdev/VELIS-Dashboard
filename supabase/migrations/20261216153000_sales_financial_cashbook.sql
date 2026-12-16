-- Consolidated sales finance foundation and cashbook automation.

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

-- Cashbook automation additions.

-- Central cashbook foundation and automatic links for stock and order ledgers.

CREATE TABLE IF NOT EXISTS public.financial_categories (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name TEXT NOT NULL UNIQUE,
    direction TEXT NOT NULL CHECK (direction IN ('inflow', 'outflow', 'both')),
    accounting_treatment TEXT NOT NULL CHECK (accounting_treatment IN (
        'revenue', 'inventory_asset', 'cogs', 'operating_expense', 'equity', 'liability', 'transfer', 'none'
    )),
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.financial_movements
    ADD COLUMN IF NOT EXISTS financial_category_id UUID
        REFERENCES public.financial_categories(id) ON DELETE RESTRICT,
    ADD COLUMN IF NOT EXISTS stock_batch_id UUID
        REFERENCES public.stock_batches(id) ON DELETE RESTRICT;

CREATE UNIQUE INDEX IF NOT EXISTS uq_financial_movements_order_transaction
    ON public.financial_movements(order_transaction_id)
    WHERE order_transaction_id IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS uq_financial_movements_stock_batch
    ON public.financial_movements(stock_batch_id)
    WHERE stock_batch_id IS NOT NULL;

INSERT INTO public.financial_accounts (name, account_type)
VALUES ('InstaPay', 'other'), ('Bosta Wallet', 'wallet')
ON CONFLICT (name) DO NOTHING;

INSERT INTO public.financial_categories (name, direction, accounting_treatment)
VALUES
    ('Stock and production costs', 'outflow', 'inventory_asset'),
    ('Order collection', 'inflow', 'none'),
    ('Bosta shipping fees', 'outflow', 'operating_expense'),
    ('FlexShip collection', 'inflow', 'none'),
    ('Order payment', 'inflow', 'none'),
    ('Order adjustment', 'both', 'none')
ON CONFLICT (name) DO NOTHING;

ALTER TABLE public.financial_categories ENABLE ROW LEVEL SECURITY;
DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_policies
        WHERE schemaname = 'public' AND tablename = 'financial_categories'
          AND policyname = 'manager_full_access'
    ) THEN
        CREATE POLICY manager_full_access ON public.financial_categories
            FOR ALL TO authenticated
            USING ((SELECT auth.jwt() -> 'app_metadata' ->> 'role') = 'manager')
            WITH CHECK ((SELECT auth.jwt() -> 'app_metadata' ->> 'role') = 'manager');
    END IF;
END;
$$;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.financial_categories TO authenticated;

CREATE OR REPLACE VIEW public.financial_account_balances
WITH (security_invoker = true) AS
SELECT
    fa.id AS financial_account_id,
    fa.name,
    fa.account_type,
    fa.opening_balance,
    fa.opening_balance_at,
    fa.is_active,
    fa.opening_balance
      + COALESCE(SUM(CASE
          WHEN fm.movement_type IN ('inflow', 'transfer_in') THEN fm.amount
          WHEN fm.movement_type IN ('outflow', 'transfer_out') THEN -fm.amount
          ELSE 0
        END), 0) AS current_balance
FROM public.financial_accounts fa
LEFT JOIN public.financial_movements fm
    ON fm.financial_account_id = fa.id
   AND fm.movement_type <> 'opening_balance'
GROUP BY fa.id;

GRANT SELECT ON public.financial_account_balances TO authenticated;

-- Each newly settled/verified order ledger entry posts at most one cash movement.
-- Bosta sources settle into Bosta Wallet; InstaPay/manual order entries use InstaPay.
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

    -- Avoid importing pre-existing ledger rows merely because a sync rewrites
    -- unchanged values after this migration is deployed.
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

    SELECT id INTO v_account_id FROM public.financial_accounts
    WHERE name = CASE WHEN v_is_bosta THEN 'Bosta Wallet' ELSE 'InstaPay' END;
    IF v_account_id IS NULL THEN
        RAISE EXCEPTION 'Required financial account is missing for order transaction';
    END IF;

    SELECT id INTO v_category_id FROM public.financial_categories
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

DROP TRIGGER IF EXISTS trg_sync_order_transaction_financial_movement ON public.order_transactions;
CREATE TRIGGER trg_sync_order_transaction_financial_movement
AFTER INSERT OR UPDATE OF status, amount, direction, source, reference_number, notes, occurred_at
ON public.order_transactions
FOR EACH ROW EXECUTE FUNCTION public.sync_order_transaction_to_financial_movement();

-- Confirmation and the linked cash outflow commit or roll back together.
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
            SELECT id INTO v_account_id FROM public.financial_accounts WHERE name = 'InstaPay';
            SELECT id INTO v_category_id FROM public.financial_categories
                WHERE name = 'Stock and production costs';
            IF v_account_id IS NULL OR v_category_id IS NULL THEN
                RAISE EXCEPTION 'InstaPay account or stock cost category is missing';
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

DROP TRIGGER IF EXISTS trg_record_confirmed_batch_financial_movement ON public.stock_batches;
CREATE TRIGGER trg_record_confirmed_batch_financial_movement
AFTER UPDATE OF status ON public.stock_batches
FOR EACH ROW EXECUTE FUNCTION public.record_confirmed_batch_financial_movement();

-- Account opening balances are edited from the dashboard settings screen.
GRANT UPDATE (opening_balance, opening_balance_at) ON public.financial_accounts TO authenticated;
