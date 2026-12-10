-- Fictional records for a newly created database. Run once, after schema.sql.
BEGIN;
SET LOCAL TIME ZONE 'UTC';

INSERT INTO customers (name, email) VALUES
    ('Alex Moyo', 'alex@example.com'),
    ('Sam Dube', 'sam@example.com'),
    ('Jamie Ncube', 'jamie@example.com');

INSERT INTO recipients (customer_id, name) VALUES
    (1, 'Robin Moyo'),
    (1, 'Taylor Moyo'),
    (2, 'Casey Dube'),
    (3, 'Morgan Ncube');

-- Relative dates keep the reports useful when the demo is started on another day.
-- Jamie has a saved recipient but has never sent a transfer.
INSERT INTO transfers (customer_id, recipient_id, amount, fee, total, status, created_at) VALUES
    (1, 1, 100.00, 3.00, 103.00, 'PENDING', CURRENT_TIMESTAMP - INTERVAL '2 hours'),
    (1, 2, 10.00, 2.00, 12.00, 'PAID', DATE_TRUNC('month', CURRENT_TIMESTAMP)),
    (1, 1, 50.00, 2.00, 52.00, 'FAILED', DATE_TRUNC('month', CURRENT_TIMESTAMP)),
    (1, 2, 66.67, 2.00, 68.67, 'CANCELLED', DATE_TRUNC('month', CURRENT_TIMESTAMP)),
    (1, 1, 1000.00, 30.00, 1030.00, 'PAID', DATE_TRUNC('month', CURRENT_TIMESTAMP) - INTERVAL '1 day'),
    (2, 3, 200.00, 6.00, 206.00, 'PAID', DATE_TRUNC('month', CURRENT_TIMESTAMP)),
    (2, 3, 75.00, 2.25, 77.25, 'PENDING', CURRENT_TIMESTAMP - INTERVAL '30 minutes'),
    (2, 3, 500.00, 15.00, 515.00, 'FAILED', DATE_TRUNC('month', CURRENT_TIMESTAMP)),
    (2, 3, 20.00, 2.00, 22.00, 'CANCELLED', DATE_TRUNC('month', CURRENT_TIMESTAMP) - INTERVAL '2 days'),
    (2, 3, 250.00, 7.50, 257.50, 'PENDING', DATE_TRUNC('month', CURRENT_TIMESTAMP) - INTERVAL '3 days');

COMMIT;
