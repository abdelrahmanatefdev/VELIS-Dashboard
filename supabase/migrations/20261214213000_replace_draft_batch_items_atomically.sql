-- Replace a draft batch's variant quantities atomically and serialize the
-- operation against batch confirmation.
CREATE OR REPLACE FUNCTION public.replace_draft_stock_batch_items(
    p_batch_id UUID,
    p_items JSONB
)
RETURNS UUID
LANGUAGE plpgsql
AS $$
DECLARE
    v_batch public.stock_batches%ROWTYPE;
BEGIN
    SELECT *
    INTO v_batch
    FROM public.stock_batches
    WHERE id = p_batch_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Stock batch not found'
            USING ERRCODE = 'P0002';
    END IF;

    IF v_batch.status <> 'Draft' THEN
        RAISE EXCEPTION 'Variant quantities can only be edited while the batch is Draft'
            USING ERRCODE = 'P0001';
    END IF;

    IF p_items IS NULL OR jsonb_typeof(p_items) <> 'array' THEN
        RAISE EXCEPTION 'Batch items must be provided as an array'
            USING ERRCODE = '22023';
    END IF;

    IF jsonb_array_length(p_items) = 0 THEN
        RAISE EXCEPTION 'At least one variant quantity must be greater than zero'
            USING ERRCODE = '22023';
    END IF;

    DELETE FROM public.stock_batch_items
    WHERE stock_batch_id = p_batch_id;

    INSERT INTO public.stock_batch_items (
        stock_batch_id,
        product_id,
        product_variant_id,
        quantity
    )
    SELECT
        p_batch_id,
        v_batch.product_id,
        item.product_variant_id,
        item.quantity
    FROM jsonb_to_recordset(p_items) AS item(
        product_variant_id UUID,
        quantity INTEGER
    );

    RETURN p_batch_id;
END;
$$;

REVOKE ALL ON FUNCTION public.replace_draft_stock_batch_items(UUID, JSONB) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.replace_draft_stock_batch_items(UUID, JSONB) FROM anon;
GRANT EXECUTE ON FUNCTION public.replace_draft_stock_batch_items(UUID, JSONB) TO authenticated;
