-- Add cash as a tracked account. InstaPay remains the internal account name
-- because existing automatic ledger functions still post to it; the UI labels
-- that account as Visa.
INSERT INTO public.financial_accounts (name, account_type)
VALUES ('Cash', 'cash')
ON CONFLICT (name) DO NOTHING;
