-- Discounts and expected refunds on transactions.
--  * discount_type/value: reduces what tagged friends / splits are charged.
--    transactions.amount stays the original amount, so totals never change.
--  * expected_refund: the expense is waiting for money back (shown in Balances → Refunds).
--  * refund_tx_id: the income transaction that turned out to be the refund (link only).
ALTER TABLE transactions ADD COLUMN IF NOT EXISTS discount_type text CHECK (discount_type IN ('percent', 'amount'));
ALTER TABLE transactions ADD COLUMN IF NOT EXISTS discount_value numeric(12,2);
ALTER TABLE transactions ADD COLUMN IF NOT EXISTS expected_refund boolean NOT NULL DEFAULT false;
ALTER TABLE transactions ADD COLUMN IF NOT EXISTS refund_tx_id uuid REFERENCES transactions(id) ON DELETE SET NULL;
ALTER TABLE transactions ADD COLUMN IF NOT EXISTS refund_received_at timestamptz;

CREATE INDEX IF NOT EXISTS transactions_expected_refund_idx
  ON transactions (user_id, date DESC) WHERE expected_refund = true;
