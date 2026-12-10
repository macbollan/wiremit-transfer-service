BEGIN;

CREATE TABLE customers (
    id INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    name TEXT NOT NULL CHECK (length(trim(name)) > 0),
    email TEXT NOT NULL UNIQUE
);

CREATE TABLE recipients (
    id INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    customer_id INTEGER NOT NULL REFERENCES customers(id),
    name TEXT NOT NULL CHECK (length(trim(name)) > 0),

    -- The transfer table uses this pair to check recipient ownership.
    UNIQUE (id, customer_id)
);

CREATE TABLE transfers (
    id INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    customer_id INTEGER NOT NULL REFERENCES customers(id),
    recipient_id INTEGER NOT NULL,
    amount NUMERIC(12, 2) NOT NULL,
    fee NUMERIC(12, 2) NOT NULL,
    total NUMERIC(12, 2) NOT NULL,
    status TEXT NOT NULL DEFAULT 'PENDING',
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT transfer_recipient_owner
        FOREIGN KEY (recipient_id, customer_id)
        REFERENCES recipients(id, customer_id),
    CONSTRAINT transfer_amount_range CHECK (amount BETWEEN 10.00 AND 1000.00),
    CONSTRAINT transfer_fee_correct CHECK (fee = GREATEST(2.00, ROUND(amount * 0.03, 2))),
    CONSTRAINT transfer_total_correct CHECK (total = amount + fee),
    CONSTRAINT transfer_status_valid CHECK (status IN ('PENDING', 'PAID', 'FAILED', 'CANCELLED'))
);

-- Supports listing a customer's transfers in date order.
CREATE INDEX transfers_customer_created_at_idx ON transfers (customer_id, created_at DESC, id DESC);

-- Supports the report of pending transfers older than an hour.
CREATE INDEX transfers_pending_created_at_idx ON transfers (created_at) WHERE status = 'PENDING';

COMMIT;
