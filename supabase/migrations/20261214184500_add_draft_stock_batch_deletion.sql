-- Allow managers to delete a draft batch and its draft-only production data
-- as one transaction. Confirmed and closed batches remain protected.
CREATE OR REPLACE FUNCTION public.delete_draft_stock_batch(
    p_batch_id UUID
)
RETURNS UUID
LANGUAGE plpgsql
AS $$
DECLARE
    v_status VARCHAR(30);
BEGIN
    SELECT status
    INTO v_status
    FROM public.stock_batches
    WHERE id = p_batch_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Stock batch not found'
            USING ERRCODE = 'P0002';
    END IF;

    IF v_status <> 'Draft' THEN
        RAISE EXCEPTION 'Only Draft stock batches can be deleted'
            USING ERRCODE = 'P0001';
    END IF;

    DELETE FROM public.stock_batch_cost_history
    WHERE stock_batch_id = p_batch_id;

    DELETE FROM public.stock_batch_costs
    WHERE stock_batch_id = p_batch_id;

    DELETE FROM public.stock_batch_expenses
    WHERE stock_batch_id = p_batch_id;

    DELETE FROM public.stock_batch_items
    WHERE stock_batch_id = p_batch_id;

    DELETE FROM public.stock_batches
    WHERE id = p_batch_id;

    RETURN p_batch_id;
END;
$$;

REVOKE ALL ON FUNCTION public.delete_draft_stock_batch(UUID) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.delete_draft_stock_batch(UUID) FROM anon;
GRANT EXECUTE ON FUNCTION public.delete_draft_stock_batch(UUID) TO authenticated;
