-- Existing direct sales predate the editable sale-date field.
-- Use their local Cairo creation date as the initial sale date.
UPDATE public.shopify_orders
SET direct_sale_date = (created_at AT TIME ZONE 'Africa/Cairo')::DATE
WHERE order_source = 'direct'
  AND direct_sale_date IS NULL;
