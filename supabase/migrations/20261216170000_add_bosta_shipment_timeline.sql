-- Persist Bosta's delivery timeline separately from the raw API payload so it
-- can be queried and rendered consistently for every linked shipment.
ALTER TABLE public.bosta_shipments
    ADD COLUMN IF NOT EXISTS timeline JSONB NOT NULL DEFAULT '[]'::jsonb;

UPDATE public.bosta_shipments
SET timeline = raw_payload -> 'timeline'
WHERE jsonb_typeof(raw_payload -> 'timeline') = 'array'
  AND timeline = '[]'::jsonb;

COMMENT ON COLUMN public.bosta_shipments.timeline IS
    'Bosta delivery status timeline entries (value, code, date, done, desc).';
