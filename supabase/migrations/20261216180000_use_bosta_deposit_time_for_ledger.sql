-- Use Bosta's actual wallet deposit timestamp as the accounting date for
-- Bosta-originated order ledger entries.
CREATE OR REPLACE FUNCTION public.set_bosta_order_transaction_occurred_at()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
DECLARE
    v_deposited_at TIMESTAMPTZ;
BEGIN
    IF NEW.source IN ('bosta_cod', 'bosta_flexship', 'bosta_fee')
       AND NEW.bosta_shipment_id IS NOT NULL THEN
        SELECT deposited_at
        INTO v_deposited_at
        FROM public.bosta_shipments
        WHERE id = NEW.bosta_shipment_id;

        IF v_deposited_at IS NOT NULL THEN
            NEW.occurred_at := v_deposited_at;
        END IF;
    END IF;

    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_set_bosta_order_transaction_occurred_at
    ON public.order_transactions;
CREATE TRIGGER trg_set_bosta_order_transaction_occurred_at
BEFORE INSERT OR UPDATE OF source, bosta_shipment_id, occurred_at
ON public.order_transactions
FOR EACH ROW
EXECUTE FUNCTION public.set_bosta_order_transaction_occurred_at();

CREATE OR REPLACE FUNCTION public.sync_bosta_deposit_time_to_order_ledger()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
    IF NEW.deposited_at IS NOT NULL
       AND NEW.deposited_at IS DISTINCT FROM OLD.deposited_at THEN
        UPDATE public.order_transactions
        SET occurred_at = NEW.deposited_at
        WHERE bosta_shipment_id = NEW.id
          AND source IN ('bosta_cod', 'bosta_flexship', 'bosta_fee')
          AND occurred_at IS DISTINCT FROM NEW.deposited_at;
    END IF;
    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_sync_bosta_deposit_time_to_order_ledger
    ON public.bosta_shipments;
CREATE TRIGGER trg_sync_bosta_deposit_time_to_order_ledger
AFTER UPDATE OF deposited_at ON public.bosta_shipments
FOR EACH ROW
EXECUTE FUNCTION public.sync_bosta_deposit_time_to_order_ledger();

-- Correct existing entries using the shipment settlement timestamp. The
-- existing after-update trigger then syncs the corrected date to the
-- corresponding financial movement.
UPDATE public.order_transactions AS transaction
SET occurred_at = shipment.deposited_at
FROM public.bosta_shipments AS shipment
WHERE transaction.bosta_shipment_id = shipment.id
  AND transaction.source IN ('bosta_cod', 'bosta_flexship', 'bosta_fee')
  AND shipment.deposited_at IS NOT NULL
  AND transaction.occurred_at IS DISTINCT FROM shipment.deposited_at;
