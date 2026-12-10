-- Use UTC consistently for calendar-month reports.
SET TIME ZONE 'UTC';

-- (a) Pending transfers older than one hour, oldest first.
SELECT t.id, c.name AS customer_name, r.name AS recipient_name,
       t.amount, t.fee, t.total, t.status, t.created_at
FROM transfers AS t
JOIN customers AS c ON c.id = t.customer_id
JOIN recipients AS r ON r.id = t.recipient_id AND r.customer_id = t.customer_id
WHERE t.status = 'PENDING'
  AND t.created_at < CURRENT_TIMESTAMP - INTERVAL '1 hour'
ORDER BY t.created_at ASC, t.id ASC;

-- (b) This month's total amounts and fees per customer, highest amount first.
-- All statuses are included because the brief does not limit this report to PAID.
SELECT c.id AS customer_id, c.name AS customer_name,
       SUM(t.amount) AS total_amount, SUM(t.fee) AS total_fees
FROM customers AS c
JOIN transfers AS t ON t.customer_id = c.id
WHERE t.created_at >= DATE_TRUNC('month', CURRENT_TIMESTAMP)
  AND t.created_at < DATE_TRUNC('month', CURRENT_TIMESTAMP) + INTERVAL '1 month'
GROUP BY c.id, c.name
ORDER BY total_amount DESC, total_fees DESC, c.id ASC;

-- (c) Customers with no transfer records, regardless of status.
SELECT c.id, c.name, c.email
FROM customers AS c
WHERE NOT EXISTS (
    SELECT 1 FROM transfers AS t WHERE t.customer_id = c.id
)
ORDER BY c.id ASC;
