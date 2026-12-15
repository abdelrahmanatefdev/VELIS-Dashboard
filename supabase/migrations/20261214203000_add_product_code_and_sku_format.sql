-- =========================================================
-- MIGRATION 007: PRODUCT CODE & AUTO SKU FORMAT
-- SKU format: <product_code>-<size_name>-<color_name>
-- =========================================================

-- 1. Add product_code column to public.products
ALTER TABLE public.products
ADD COLUMN IF NOT EXISTS product_code VARCHAR(50);

-- Backfill existing products that do not yet have a product_code
UPDATE public.products
SET product_code = UPPER(SUBSTRING(REPLACE(id::TEXT, '-', ''), 1, 6))
WHERE product_code IS NULL OR BTRIM(product_code) = '';

-- Enforce unique product_code (case-insensitive)
CREATE UNIQUE INDEX IF NOT EXISTS uq_products_product_code
    ON public.products (UPPER(BTRIM(product_code)))
    WHERE product_code IS NOT NULL;

-- 2. Update SKU generation function on variant insert
CREATE OR REPLACE FUNCTION public.generate_variant_sku()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
DECLARE
    v_product_code TEXT;
    v_size_name TEXT;
    v_color_name TEXT;
BEGIN
    SELECT BTRIM(product_code) INTO v_product_code
    FROM public.products
    WHERE id = NEW.product_id;

    SELECT BTRIM(name) INTO v_size_name
    FROM public.product_sizes
    WHERE id = NEW.product_size_id;

    SELECT BTRIM(name) INTO v_color_name
    FROM public.product_colors
    WHERE id = NEW.product_color_id;

    IF v_product_code IS NOT NULL AND v_product_code <> ''
       AND v_size_name IS NOT NULL AND v_size_name <> ''
       AND v_color_name IS NOT NULL AND v_color_name <> '' THEN
        NEW.sku := v_product_code || '-' || v_size_name || '-' || v_color_name;
    ELSE
        NEW.sku := 'SKU-' || UPPER(REPLACE(NEW.id::TEXT, '-', ''));
    END IF;

    RETURN NEW;
END;
$$;

-- 3. Sync variant SKUs when product_code, size name, or color name changes
CREATE OR REPLACE FUNCTION public.sync_product_variant_skus(p_product_id UUID)
RETURNS VOID
LANGUAGE plpgsql
AS $$
BEGIN
    UPDATE public.product_variants pv
    SET sku = BTRIM(p.product_code) || '-' || BTRIM(ps.name) || '-' || BTRIM(pc.name)
    FROM public.products p,
         public.product_sizes ps,
         public.product_colors pc
    WHERE pv.product_id = p_product_id
      AND p.id = pv.product_id
      AND ps.id = pv.product_size_id
      AND pc.id = pv.product_color_id
      AND p.product_code IS NOT NULL
      AND BTRIM(p.product_code) <> '';
END;
$$;

CREATE OR REPLACE FUNCTION public.on_product_code_updated()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
    IF NEW.product_code IS DISTINCT FROM OLD.product_code THEN
        PERFORM public.sync_product_variant_skus(NEW.id);
    END IF;
    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_product_code_updated ON public.products;
CREATE TRIGGER trg_product_code_updated
AFTER UPDATE OF product_code ON public.products
FOR EACH ROW
EXECUTE FUNCTION public.on_product_code_updated();

CREATE OR REPLACE FUNCTION public.on_product_size_name_updated()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
    IF NEW.name IS DISTINCT FROM OLD.name THEN
        PERFORM public.sync_product_variant_skus(NEW.product_id);
    END IF;
    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_product_size_name_updated ON public.product_sizes;
CREATE TRIGGER trg_product_size_name_updated
AFTER UPDATE OF name ON public.product_sizes
FOR EACH ROW
EXECUTE FUNCTION public.on_product_size_name_updated();

CREATE OR REPLACE FUNCTION public.on_product_color_name_updated()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
    IF NEW.name IS DISTINCT FROM OLD.name THEN
        PERFORM public.sync_product_variant_skus(NEW.product_id);
    END IF;
    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_product_color_name_updated ON public.product_colors;
CREATE TRIGGER trg_product_color_name_updated
AFTER UPDATE OF name ON public.product_colors
FOR EACH ROW
EXECUTE FUNCTION public.on_product_color_name_updated();

-- Backfill existing variant SKUs to the new format
UPDATE public.product_variants pv
SET sku = BTRIM(p.product_code) || '-' || BTRIM(ps.name) || '-' || BTRIM(pc.name)
FROM public.products p,
     public.product_sizes ps,
     public.product_colors pc
WHERE p.id = pv.product_id
  AND ps.id = pv.product_size_id
  AND pc.id = pv.product_color_id
  AND p.product_code IS NOT NULL
  AND BTRIM(p.product_code) <> '';
