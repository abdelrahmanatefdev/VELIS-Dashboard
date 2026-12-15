-- Hard-delete a product size or color only when none of its variants are
-- referenced by any stock batch. Unused generated variants are removed too.
CREATE OR REPLACE FUNCTION public.delete_product_attribute(
    p_product_id UUID,
    p_attribute_id UUID,
    p_attribute_type TEXT
)
RETURNS UUID
LANGUAGE plpgsql
AS $$
DECLARE
    v_attribute_id UUID;
BEGIN
    IF p_attribute_type = 'size' THEN
        SELECT id INTO v_attribute_id
        FROM public.product_sizes
        WHERE id = p_attribute_id AND product_id = p_product_id
        FOR UPDATE;

        IF NOT FOUND THEN
            RAISE EXCEPTION 'Product size not found' USING ERRCODE = 'P0002';
        END IF;

        IF EXISTS (
            SELECT 1
            FROM public.product_variants pv
            JOIN public.stock_batch_items sbi
              ON sbi.product_variant_id = pv.id
            WHERE pv.product_id = p_product_id
              AND pv.product_size_id = p_attribute_id
        ) THEN
            RAISE EXCEPTION 'This size has variants in a stock batch and cannot be deleted.'
                USING ERRCODE = 'P0001';
        END IF;

        DELETE FROM public.product_variants
        WHERE product_id = p_product_id
          AND product_size_id = p_attribute_id;
        DELETE FROM public.product_sizes
        WHERE id = p_attribute_id AND product_id = p_product_id;

    ELSIF p_attribute_type = 'color' THEN
        SELECT id INTO v_attribute_id
        FROM public.product_colors
        WHERE id = p_attribute_id AND product_id = p_product_id
        FOR UPDATE;

        IF NOT FOUND THEN
            RAISE EXCEPTION 'Product color not found' USING ERRCODE = 'P0002';
        END IF;

        IF EXISTS (
            SELECT 1
            FROM public.product_variants pv
            JOIN public.stock_batch_items sbi
              ON sbi.product_variant_id = pv.id
            WHERE pv.product_id = p_product_id
              AND pv.product_color_id = p_attribute_id
        ) THEN
            RAISE EXCEPTION 'This color has variants in a stock batch and cannot be deleted.'
                USING ERRCODE = 'P0001';
        END IF;

        DELETE FROM public.product_variants
        WHERE product_id = p_product_id
          AND product_color_id = p_attribute_id;
        DELETE FROM public.product_colors
        WHERE id = p_attribute_id AND product_id = p_product_id;

    ELSE
        RAISE EXCEPTION 'Attribute type must be size or color'
            USING ERRCODE = '22023';
    END IF;

    RETURN p_attribute_id;
END;
$$;

REVOKE ALL ON FUNCTION public.delete_product_attribute(UUID, UUID, TEXT) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.delete_product_attribute(UUID, UUID, TEXT) FROM anon;
GRANT EXECUTE ON FUNCTION public.delete_product_attribute(UUID, UUID, TEXT) TO authenticated;
