
-- =========================================================
-- MIGRATION 003: INVENTORY
-- =========================================================

-- =========================================================
-- 1. STOCK LAYERS
-- Each confirmed batch item will create one FIFO layer.
-- =========================================================

CREATE TABLE public.stock_layers (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    stock_batch_item_id UUID NOT NULL UNIQUE
        REFERENCES public.stock_batch_items(id)
        ON DELETE RESTRICT,

    product_variant_id UUID NOT NULL
        REFERENCES public.product_variants(id)
        ON DELETE RESTRICT,

    original_quantity INTEGER NOT NULL
        CHECK (original_quantity > 0),

    remaining_quantity INTEGER NOT NULL
        CHECK (remaining_quantity >= 0),

    damaged_quantity INTEGER NOT NULL DEFAULT 0
        CHECK (damaged_quantity >= 0),

    under_repair_quantity INTEGER NOT NULL DEFAULT 0
        CHECK (under_repair_quantity >= 0),

    initial_unit_cost NUMERIC(14,4) NOT NULL
        CHECK (initial_unit_cost >= 0),

    current_unit_cost NUMERIC(14,4) NOT NULL
        CHECK (current_unit_cost >= 0),

    received_at TIMESTAMPTZ NOT NULL,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT chk_stock_layer_quantities
        CHECK (
            remaining_quantity <= original_quantity
            AND damaged_quantity + under_repair_quantity
                <= remaining_quantity
        )
);

-- =========================================================
-- 2. INVENTORY BALANCES
-- One balance record per product variant.
-- =========================================================

CREATE TABLE public.inventory_balances (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    product_variant_id UUID NOT NULL UNIQUE
        REFERENCES public.product_variants(id)
        ON DELETE RESTRICT,

    on_hand_quantity INTEGER NOT NULL DEFAULT 0
        CHECK (on_hand_quantity >= 0),

    damaged_quantity INTEGER NOT NULL DEFAULT 0
        CHECK (damaged_quantity >= 0),

    under_repair_quantity INTEGER NOT NULL DEFAULT 0
        CHECK (under_repair_quantity >= 0),

    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT chk_inventory_balance_quantities
        CHECK (
            damaged_quantity + under_repair_quantity
                <= on_hand_quantity
        )
);

-- Available quantity is calculated, not independently stored.
-- Formula:
-- on_hand_quantity - damaged_quantity - under_repair_quantity

CREATE OR REPLACE VIEW public.inventory_available_stock AS
SELECT
    id,
    product_variant_id,
    on_hand_quantity,
    damaged_quantity,
    under_repair_quantity,
    (
        on_hand_quantity
        - damaged_quantity
        - under_repair_quantity
    ) AS available_quantity,
    updated_at
FROM public.inventory_balances;

-- =========================================================
-- 3. INVENTORY MOVEMENTS
-- Records physical and stock-status changes.
-- =========================================================

CREATE TABLE public.inventory_movements (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    product_variant_id UUID NOT NULL
        REFERENCES public.product_variants(id)
        ON DELETE RESTRICT,

    stock_layer_id UUID
        REFERENCES public.stock_layers(id)
        ON DELETE RESTRICT,

    movement_type VARCHAR(40) NOT NULL
        CHECK (
            movement_type IN (
                'StockReceived',
                'SaleShipped',
                'DirectSale',
                'ManualIncrease',
                'ManualDecrease',
                'MarkedDamaged',
                'RestoredFromDamaged',
                'MarkedUnderRepair',
                'RestoredFromRepair',
                'InventoryCorrection'
            )
        ),

    -- Signed physical quantity change.
    quantity_change INTEGER NOT NULL DEFAULT 0,

    -- Signed damaged quantity change.
    damaged_quantity_change INTEGER NOT NULL DEFAULT 0,

    -- Signed under-repair quantity change.
    under_repair_quantity_change INTEGER NOT NULL DEFAULT 0,

    reference_type VARCHAR(40),
    reference_id UUID,

    reason TEXT,

    created_by UUID,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT chk_movement_has_change
        CHECK (
            quantity_change <> 0
            OR damaged_quantity_change <> 0
            OR under_repair_quantity_change <> 0
        )
);

-- =========================================================
-- 4. ORDER ITEM STOCK ALLOCATIONS
-- Connects future Orders module to FIFO stock layers.
-- =========================================================

CREATE TABLE public.order_item_stock_allocations (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    -- References the future Orders module.
    -- FK will be added when OrderItems is implemented.
    order_item_id UUID NOT NULL,

    stock_layer_id UUID NOT NULL
        REFERENCES public.stock_layers(id)
        ON DELETE RESTRICT,

    quantity INTEGER NOT NULL
        CHECK (quantity > 0),

    unit_cost NUMERIC(14,4) NOT NULL
        CHECK (unit_cost >= 0),

    total_cost NUMERIC(18,4)
        GENERATED ALWAYS AS (quantity * unit_cost) STORED,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- =========================================================
-- 5. INDEXES
-- =========================================================

CREATE INDEX idx_stock_layers_variant
    ON public.stock_layers(product_variant_id);

CREATE INDEX idx_stock_layers_received_fifo
    ON public.stock_layers(received_at, created_at);

CREATE INDEX idx_inventory_movements_variant
    ON public.inventory_movements(product_variant_id);

CREATE INDEX idx_inventory_movements_layer
    ON public.inventory_movements(stock_layer_id);

CREATE INDEX idx_inventory_movements_created
    ON public.inventory_movements(created_at);

CREATE INDEX idx_inventory_movements_reference
    ON public.inventory_movements(reference_type, reference_id);

CREATE INDEX idx_order_allocations_order_item
    ON public.order_item_stock_allocations(order_item_id);

CREATE INDEX idx_order_allocations_stock_layer
    ON public.order_item_stock_allocations(stock_layer_id);

-- =========================================================
-- 6. UPDATED_AT TRIGGERS
-- Reuses function from Migration 001.
-- =========================================================

CREATE TRIGGER trg_stock_layers_updated_at
BEFORE UPDATE ON public.stock_layers
FOR EACH ROW
EXECUTE FUNCTION public.set_updated_at();

CREATE TRIGGER trg_inventory_balances_updated_at
BEFORE UPDATE ON public.inventory_balances
FOR EACH ROW
EXECUTE FUNCTION public.set_updated_at();

CREATE TRIGGER trg_order_allocations_updated_at
BEFORE UPDATE ON public.order_item_stock_allocations
FOR EACH ROW
EXECUTE FUNCTION public.set_updated_at();

-- =========================================================
-- 7. ROW LEVEL SECURITY
-- No client access policies yet.
-- Policies will be implemented with authentication.
-- =========================================================

ALTER TABLE public.stock_layers
ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.inventory_balances
ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.inventory_movements
ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.order_item_stock_allocations
ENABLE ROW LEVEL SECURITY;

-- =========================================================
-- END OF MIGRATION 003
-- =========================================================





