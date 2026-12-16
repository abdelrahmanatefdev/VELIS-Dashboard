-- Seed the configurable categories requested for the Cashbook.
-- The financial_categories table and RLS policies are created by the
-- preceding sales_financial_cashbook migration.

INSERT INTO public.financial_categories (name, direction, accounting_treatment)
VALUES
    -- Money coming in
    ('Customer payments', 'inflow', 'none'),
    ('Bosta settlements', 'inflow', 'none'),
    ('Owner investments', 'inflow', 'equity'),
    ('Loans received', 'inflow', 'liability'),
    ('Other income', 'inflow', 'revenue'),

    -- Money going out
    ('Fabric purchases', 'outflow', 'inventory_asset'),
    ('Manufacturing payments', 'outflow', 'inventory_asset'),
    ('Printing payments', 'outflow', 'inventory_asset'),
    ('Advertising', 'outflow', 'operating_expense'),
    ('Shipping fees', 'outflow', 'operating_expense'),
    ('Packaging', 'outflow', 'inventory_asset'),
    ('Salaries', 'outflow', 'operating_expense'),
    ('Rent', 'outflow', 'operating_expense'),
    ('Software subscriptions', 'outflow', 'operating_expense'),
    ('Refunds', 'outflow', 'revenue'),
    ('Owner withdrawals', 'outflow', 'equity'),
    ('Loan repayments', 'outflow', 'liability'),
    ('Other expenses', 'outflow', 'operating_expense'),

    -- Internal movements
    ('InstaPay to Bosta Wallet', 'both', 'transfer'),
    ('Bosta Wallet to InstaPay', 'both', 'transfer')
ON CONFLICT (name) DO NOTHING;
