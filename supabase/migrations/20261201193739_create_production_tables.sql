
-- =========================================================
-- MIGRATION 002: PRODUCTION
-- =========================================================

-- =========================================================
-- 1. STOCK BATCHES
-- =========================================================

CREATE TABLE public.stock_batches (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    product_id UUID NOT NULL
        REFERENCES public.products(id) ON DELETE RESTRICT,

    batch_number VARCHAR(50) NOT NULL,

    production_date DATE,
    received_date DATE,

    total_pieces INTEGER NOT NULL DEFAULT 0
        CHECK (total_pieces >= 0),

    status VARCHAR(30) NOT NULL DEFAULT 'Draft'
        CHECK (status IN ('Draft', 'Confirmed', 'Closed')),

    notes TEXT,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT uq_product_batch_number
        UNIQUE (product_id, batch_number),

    CONSTRAINT uq_stock_batch_id_product
        UNIQUE (id, product_id)
);

-- =========================================================
-- 2. SUPPORTING PRODUCT VARIANT CONSTRAINT
-- =========================================================

-- Allows stock batch items to enforce that their variants
-- belong to the same product as their batch.

ALTER TABLE public.product_variants
ADD CONSTRAINT uq_product_variant_id_product
UNIQUE (id, product_id);

-- =========================================================
-- 3. STOCK BATCH ITEMS
-- =========================================================

CREATE TABLE public.stock_batch_items (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    stock_batch_id UUID NOT NULL,
    product_id UUID NOT NULL,
    product_variant_id UUID NOT NULL,

    quantity INTEGER NOT NULL
        CHECK (quantity > 0),

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT fk_batch_item_batch_product
        FOREIGN KEY (stock_batch_id, product_id)
        REFERENCES public.stock_batches(id, product_id)
        ON DELETE RESTRICT,

    CONSTRAINT fk_batch_item_variant_product
        FOREIGN KEY (product_variant_id, product_id)
        REFERENCES public.product_variants(id, product_id)
        ON DELETE RESTRICT,

    CONSTRAINT uq_batch_product_variant
        UNIQUE (stock_batch_id, product_variant_id)
);

-- =========================================================
-- 4. STOCK BATCH COSTS
-- =========================================================

CREATE TABLE public.stock_batch_costs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    stock_batch_id UUID NOT NULL
        REFERENCES public.stock_batches(id) ON DELETE RESTRICT,

    cost_type VARCHAR(30) NOT NULL
        CHECK (
            cost_type IN (
                'Fabric',
                'Manufacturer',
                'Printing',
                'Embroidery',
                'Packaging'
            )
        ),

    amount NUMERIC(14,2) NOT NULL
        CHECK (amount >= 0),

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT uq_stock_batch_cost_type
        UNIQUE (stock_batch_id, cost_type)
);

-- =========================================================
-- 5. STOCK BATCH EXPENSES
-- =========================================================

CREATE TABLE public.stock_batch_expenses (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    stock_batch_id UUID NOT NULL
        REFERENCES public.stock_batches(id) ON DELETE RESTRICT,

    expense_type VARCHAR(30) NOT NULL
        CHECK (
            expense_type IN (
                'Advertising',
                'Photography',
                'Other'
            )
        ),

    description TEXT,

    amount NUMERIC(14,2) NOT NULL
        CHECK (amount >= 0),

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Multiple expenses of the same type are allowed.

-- =========================================================
-- 6. STOCK BATCH COST HISTORY
-- =========================================================

CREATE TABLE public.stock_batch_cost_history (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    stock_batch_id UUID NOT NULL
        REFERENCES public.stock_batches(id) ON DELETE RESTRICT,

    stock_batch_cost_id UUID
        REFERENCES public.stock_batch_costs(id)
        ON DELETE SET NULL,

    stock_batch_expense_id UUID
        REFERENCES public.stock_batch_expenses(id)
        ON DELETE SET NULL,

    cost_type VARCHAR(30),
    expense_type VARCHAR(30),

    description TEXT,

    previous_amount NUMERIC(14,2) NOT NULL
        CHECK (previous_amount >= 0),

    new_amount NUMERIC(14,2) NOT NULL
        CHECK (new_amount >= 0),

    change_reason TEXT,

    changed_by UUID,

    changed_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT chk_cost_history_reference
        CHECK (
            (
                stock_batch_cost_id IS NOT NULL
                AND stock_batch_expense_id IS NULL
                AND cost_type IS NOT NULL
                AND expense_type IS NULL
            )
            OR
            (
                stock_batch_cost_id IS NULL
                AND stock_batch_expense_id IS NOT NULL
                AND expense_type IS NOT NULL
                AND cost_type IS NULL
            )
        )
);

-- =========================================================
-- 7. AUTOMATIC BATCH PIECES CALCULATION
-- =========================================================

CREATE OR REPLACE FUNCTION public.update_batch_total_pieces()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN

    IF TG_OP = 'UPDATE' OR TG_OP = 'DELETE' THEN

        UPDATE public.stock_batches
        SET total_pieces = (
            SELECT COALESCE(SUM(quantity), 0)
            FROM public.stock_batch_items
            WHERE stock_batch_id = OLD.stock_batch_id
        )
        WHERE id = OLD.stock_batch_id;

    END IF;

    IF TG_OP = 'INSERT' OR TG_OP = 'UPDATE' THEN

        UPDATE public.stock_batches
        SET total_pieces = (
            SELECT COALESCE(SUM(quantity), 0)
            FROM public.stock_batch_items
            WHERE stock_batch_id = NEW.stock_batch_id
        )
        WHERE id = NEW.stock_batch_id;

    END IF;

    RETURN NULL;

END;
$$;

CREATE TRIGGER trg_update_batch_total_pieces
AFTER INSERT OR UPDATE OR DELETE
ON public.stock_batch_items
FOR EACH ROW
EXECUTE FUNCTION public.update_batch_total_pieces();

-- =========================================================
-- 8. UPDATED_AT TRIGGERS
-- Reuses set_updated_at() from Migration 001.
-- =========================================================

CREATE TRIGGER trg_stock_batches_updated_at
BEFORE UPDATE ON public.stock_batches
FOR EACH ROW
EXECUTE FUNCTION public.set_updated_at();

CREATE TRIGGER trg_stock_batch_costs_updated_at
BEFORE UPDATE ON public.stock_batch_costs
FOR EACH ROW
EXECUTE FUNCTION public.set_updated_at();

CREATE TRIGGER trg_stock_batch_expenses_updated_at
BEFORE UPDATE ON public.stock_batch_expenses
FOR EACH ROW
EXECUTE FUNCTION public.set_updated_at();

-- =========================================================
-- 9. INDEXES
-- =========================================================

CREATE INDEX idx_stock_batches_product_id
    ON public.stock_batches(product_id);

CREATE INDEX idx_stock_batches_received_date
    ON public.stock_batches(received_date);

CREATE INDEX idx_stock_batches_status
    ON public.stock_batches(status);

CREATE INDEX idx_stock_batch_items_batch_id
    ON public.stock_batch_items(stock_batch_id);

CREATE INDEX idx_stock_batch_items_variant_id
    ON public.stock_batch_items(product_variant_id);

CREATE INDEX idx_stock_batch_costs_batch_id
    ON public.stock_batch_costs(stock_batch_id);

CREATE INDEX idx_stock_batch_expenses_batch_id
    ON public.stock_batch_expenses(stock_batch_id);

CREATE INDEX idx_stock_batch_history_batch_id
    ON public.stock_batch_cost_history(stock_batch_id);

-- =========================================================
-- 10. ROW LEVEL SECURITY
-- No client access policies are created yet.
-- Access policies will be added when authentication
-- and authorization are implemented.
-- =========================================================

ALTER TABLE public.stock_batches
ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.stock_batch_items
ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.stock_batch_costs
ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.stock_batch_expenses
ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.stock_batch_cost_history
ENABLE ROW LEVEL SECURITY;

-- =========================================================
-- END OF MIGRATION 002
-- =========================================================
