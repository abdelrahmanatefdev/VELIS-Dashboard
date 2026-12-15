
-- =========================================================
-- MIGRATION 001: PRODUCT CATALOG
-- =========================================================

-- 1. PRODUCTS
CREATE TABLE public.products (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    name VARCHAR(150) NOT NULL,
    description TEXT,

    default_selling_price NUMERIC(12,2) NOT NULL
        CHECK (default_selling_price >= 0),

    is_active BOOLEAN NOT NULL DEFAULT TRUE,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 2. PRODUCT SIZES
CREATE TABLE public.product_sizes (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    product_id UUID NOT NULL
        REFERENCES public.products(id) ON DELETE RESTRICT,

    name VARCHAR(50) NOT NULL,

    is_active BOOLEAN NOT NULL DEFAULT TRUE,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT uq_product_size_name
        UNIQUE (product_id, name),

    -- Required for composite foreign key from variants
    CONSTRAINT uq_product_size_id_product
        UNIQUE (id, product_id)
);

-- 3. PRODUCT COLORS
CREATE TABLE public.product_colors (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    product_id UUID NOT NULL
        REFERENCES public.products(id) ON DELETE RESTRICT,

    name VARCHAR(50) NOT NULL,

    hex_code VARCHAR(7)
        CHECK (
            hex_code IS NULL
            OR hex_code ~ '^#[0-9A-Fa-f]{6}$'
        ),

    is_active BOOLEAN NOT NULL DEFAULT TRUE,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT uq_product_color_name
        UNIQUE (product_id, name),

    -- Required for composite foreign key from variants
    CONSTRAINT uq_product_color_id_product
        UNIQUE (id, product_id)
);

-- 4. PRODUCT VARIANTS
CREATE TABLE public.product_variants (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    product_id UUID NOT NULL,
    product_size_id UUID NOT NULL,
    product_color_id UUID NOT NULL,

    sku VARCHAR(100) NOT NULL UNIQUE,

    is_active BOOLEAN NOT NULL DEFAULT TRUE,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT uq_product_variant_combination
        UNIQUE (product_id, product_size_id, product_color_id),

    CONSTRAINT fk_variant_size_product
        FOREIGN KEY (product_size_id, product_id)
        REFERENCES public.product_sizes(id, product_id)
        ON DELETE RESTRICT,

    CONSTRAINT fk_variant_color_product
        FOREIGN KEY (product_color_id, product_id)
        REFERENCES public.product_colors(id, product_id)
        ON DELETE RESTRICT
);

-- =========================================================
-- 5. AUTOMATIC SKU GENERATION
-- =========================================================

CREATE OR REPLACE FUNCTION public.generate_variant_sku()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
    IF NEW.sku IS NULL OR BTRIM(NEW.sku) = '' THEN
        NEW.sku := 'SKU-' || UPPER(
            REPLACE(NEW.id::TEXT, '-', '')
        );
    END IF;

    RETURN NEW;
END;
$$;

CREATE TRIGGER trg_generate_variant_sku
BEFORE INSERT ON public.product_variants
FOR EACH ROW
EXECUTE FUNCTION public.generate_variant_sku();

-- =========================================================
-- 6. AUTOMATIC VARIANT GENERATION
-- =========================================================

CREATE OR REPLACE FUNCTION public.generate_product_variants(
    p_product_id UUID
)
RETURNS VOID
LANGUAGE plpgsql
AS $$
BEGIN
    INSERT INTO public.product_variants (
        product_id,
        product_size_id,
        product_color_id
    )
    SELECT
        p_product_id,
        ps.id,
        pc.id
    FROM public.product_sizes ps
    CROSS JOIN public.product_colors pc
    WHERE ps.product_id = p_product_id
      AND pc.product_id = p_product_id
    ON CONFLICT (
        product_id,
        product_size_id,
        product_color_id
    ) DO NOTHING;
END;
$$;

-- =========================================================
-- 7. GENERATE VARIANTS WHEN A SIZE IS ADDED
-- =========================================================

CREATE OR REPLACE FUNCTION public.on_product_size_added()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
    PERFORM public.generate_product_variants(NEW.product_id);

    RETURN NEW;
END;
$$;

CREATE TRIGGER trg_product_size_added
AFTER INSERT ON public.product_sizes
FOR EACH ROW
EXECUTE FUNCTION public.on_product_size_added();

-- =========================================================
-- 8. GENERATE VARIANTS WHEN A COLOR IS ADDED
-- =========================================================

CREATE OR REPLACE FUNCTION public.on_product_color_added()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
    PERFORM public.generate_product_variants(NEW.product_id);

    RETURN NEW;
END;
$$;

CREATE TRIGGER trg_product_color_added
AFTER INSERT ON public.product_colors
FOR EACH ROW
EXECUTE FUNCTION public.on_product_color_added();

-- =========================================================
-- 9. UPDATED_AT FUNCTION
-- =========================================================

CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
    NEW.updated_at := NOW();
    RETURN NEW;
END;
$$;

CREATE TRIGGER trg_products_updated_at
BEFORE UPDATE ON public.products
FOR EACH ROW
EXECUTE FUNCTION public.set_updated_at();

-- =========================================================
-- 10. INDEXES
-- =========================================================

CREATE INDEX idx_product_sizes_product_id
    ON public.product_sizes(product_id);

CREATE INDEX idx_product_colors_product_id
    ON public.product_colors(product_id);

CREATE INDEX idx_product_variants_product_id
    ON public.product_variants(product_id);

CREATE INDEX idx_product_variants_size_id
    ON public.product_variants(product_size_id);

CREATE INDEX idx_product_variants_color_id
    ON public.product_variants(product_color_id);

-- =========================================================
-- 11. ROW LEVEL SECURITY
-- =========================================================

ALTER TABLE public.products ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.product_sizes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.product_colors ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.product_variants ENABLE ROW LEVEL SECURITY;

-- Temporary development policies.
-- Replace these with authenticated-user policies before
-- exposing the database to real users.

CREATE POLICY "Development access to products"
ON public.products
FOR ALL
TO anon, authenticated
USING (true)
WITH CHECK (true);

CREATE POLICY "Development access to product sizes"
ON public.product_sizes
FOR ALL
TO anon, authenticated
USING (true)
WITH CHECK (true);

CREATE POLICY "Development access to product colors"
ON public.product_colors
FOR ALL
TO anon, authenticated
USING (true)
WITH CHECK (true);

CREATE POLICY "Development access to product variants"
ON public.product_variants
FOR ALL
TO anon, authenticated
USING (true)
WITH CHECK (true);
