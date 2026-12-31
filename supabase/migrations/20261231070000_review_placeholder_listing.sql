-- Return the audited listing to review only if its placeholder is still live.
-- Preserve the seller's data and invalidate approvals from an older revision.
UPDATE momty.products
SET state='draft', review_state='pending', review_revision=review_revision+1
WHERE id='489bd792-2e42-4c29-8b4e-6f9025a7f7bc'
  AND state='active' AND review_state='approved' AND archived=0
  AND (lower(trim(name_en))='jnkjnkjn' OR lower(trim(name_ar))='jnkjnkjn');
