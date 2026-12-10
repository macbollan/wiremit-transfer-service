const express = require("express");
const { Pool } = require("pg");
const path = require("path");
require("dotenv").config({ quiet: true });

const app = express();
app.use(express.json());
app.set("view engine", "ejs");
app.set("views", path.join(__dirname, "views"));
app.use(express.static(path.join(__dirname, "public")));
const transferStatuses = ["PENDING", "PAID", "FAILED", "CANCELLED"];

// Reuse database connections instead of opening a new one for every request.
const pool = new Pool({
    host: process.env.DB_HOST || "127.0.0.1",
    port: Number(process.env.DB_PORT || 5432),
    database: process.env.POSTGRES_DB || "wiremit",
    user: process.env.POSTGRES_USER || "wiremit",
    password: process.env.POSTGRES_PASSWORD,
    connectionTimeoutMillis: 3000,
    query_timeout: 3000
});

pool.on("error", (err) => {
    console.error("Idle database connection failed:", err.code);
});

// Transfer amount validation and fee calculation.
function amountToCents(amount) {
    if (typeof amount !== "number" || !Number.isFinite(amount)) {
        throw new TypeError("Amount must be a finite number.");
    }

    if (amount < 10 || amount > 1000) {
        throw new RangeError("Amount must be between 10 and 1000 USD.");
    }

    const [dollars, cents = ""] = amount.toString().split(".");

    if (cents.length > 2) {
        throw new RangeError("Amount must have no more than two decimal places.");
    }

    // Read the decimal digits directly: 10.10 becomes 1010 cents.
    return Number(dollars) * 100 + Number(cents.padEnd(2, "0"));
}

function calculateFee(amount) {
    const amountInCents = amountToCents(amount);

    // Round the 3% fee to the nearest cent, with half cents rounded up.
    const percentageFeeInCents = Math.round((amountInCents * 3) / 100);
    const feeInCents = Math.max(200, percentageFeeInCents);

    return feeInCents / 100;
}

// IDs must fit the positive INTEGER primary keys in PostgreSQL.
function isValidId(id) {
    return Number.isInteger(id) && id > 0 && id <= 2147483647;
}

function parseId(value) {
    if (!/^[1-9]\d*$/.test(value)) return null;
    const id = Number(value);
    return isValidId(id) ? id : null;
}

// EJS supplies the saved customers and recipients; browser actions use the API.
app.get("/", async (req, res) => {
    const customers = await pool.query("SELECT id, name FROM customers ORDER BY id");
    const recipients = await pool.query("SELECT id, customer_id, name FROM recipients ORDER BY id");
    res.render("index", { customers: customers.rows, recipients: recipients.rows });
});

// Health check: the API is ready only when the database responds.
app.get("/health", async (req, res) => {
    try {
        await pool.query("SELECT 1");
        res.json({ status: "ok" });
    } catch (err) {
        console.error("Database health check failed:", err.code);
        res.status(503).json({ error: "Database is unavailable." });
    }
});

// Create a transfer. The server calculates the fee, total, and initial status.
app.post("/transfers", async (req, res) => {
    const { customerId, recipientId, amount } = req.body || {};

    if (!isValidId(customerId) || !isValidId(recipientId)) {
        return res.status(400).json({ error: "Customer and recipient IDs must be positive integers." });
    }

    let fee;
    let total;
    try {
        fee = calculateFee(amount);
        total = (amountToCents(amount) + Math.round(fee * 100)) / 100;
    } catch (err) {
        return res.status(400).json({ error: err.message });
    }

    const customer = await pool.query("SELECT id FROM customers WHERE id = $1", [customerId]);
    if (customer.rows.length === 0) {
        return res.status(400).json({ error: "Customer does not exist." });
    }

    const recipient = await pool.query(
        "SELECT id FROM recipients WHERE id = $1 AND customer_id = $2",
        [recipientId, customerId]
    );
    if (recipient.rows.length === 0) {
        return res.status(400).json({ error: "Recipient does not exist or does not belong to this customer." });
    }

    const result = await pool.query(
        `INSERT INTO transfers (customer_id, recipient_id, amount, fee, total, status)
         VALUES ($1, $2, $3, $4, $5, 'PENDING')
         RETURNING *`,
        [customerId, recipientId, amount, fee, total]
    );
    return res.status(201).json(result.rows[0]);
});

app.get("/transfers/:id", async (req, res) => {
    const id = parseId(req.params.id);
    if (id === null) {
        return res.status(400).json({ error: "Transfer ID must be a positive integer." });
    }

    const result = await pool.query("SELECT * FROM transfers WHERE id = $1", [id]);
    if (result.rows.length === 0) {
        return res.status(404).json({ error: "Transfer not found." });
    }
    return res.json(result.rows[0]);
});

app.patch("/transfers/:id/cancel", async (req, res) => {
    const id = parseId(req.params.id);
    if (id === null) {
        return res.status(400).json({ error: "Transfer ID must be a positive integer." });
    }

    // Check the status in the UPDATE itself so two requests cannot both cancel it.
    const result = await pool.query(
        `UPDATE transfers SET status = 'CANCELLED'
         WHERE id = $1 AND status = 'PENDING'
         RETURNING *`,
        [id]
    );
    if (result.rows.length > 0) {
        return res.json(result.rows[0]);
    }

    const transfer = await pool.query("SELECT id FROM transfers WHERE id = $1", [id]);
    if (transfer.rows.length === 0) {
        return res.status(404).json({ error: "Transfer not found." });
    }
    return res.status(409).json({ error: "Only PENDING transfers can be cancelled." });
});

app.get("/customers/:id/transfers", async (req, res) => {
    const customerId = parseId(req.params.id);
    if (customerId === null) {
        return res.status(400).json({ error: "Customer ID must be a positive integer." });
    }

    const status = req.query.status;
    if (status !== undefined && !transferStatuses.includes(status)) {
        return res.status(400).json({ error: "Status must be PENDING, PAID, FAILED, or CANCELLED." });
    }

    const customer = await pool.query("SELECT id FROM customers WHERE id = $1", [customerId]);
    if (customer.rows.length === 0) {
        return res.status(404).json({ error: "Customer not found." });
    }

    let query = "SELECT * FROM transfers WHERE customer_id = $1";
    const values = [customerId];
    if (status !== undefined) {
        query += " AND status = $2";
        values.push(status);
    }
    query += " ORDER BY created_at DESC, id DESC";

    const result = await pool.query(query, values);
    return res.json(result.rows);
});

app.use((req, res) => {
    res.status(404).json({ error: "Route not found." });
});

// Express 5 forwards rejected async database queries to this error handler.
app.use((err, req, res, next) => {
    if (err.type === "entity.parse.failed") {
        return res.status(400).json({ error: "Request body must be valid JSON." });
    }
    if (err.type === "entity.too.large") {
        return res.status(413).json({ error: "Request body is too large." });
    }
    if (err.code === "23503") {
        return res.status(400).json({ error: "Customer or recipient is no longer valid." });
    }
    console.error("Request failed:", err.code || err.name);
    return res.status(500).json({ error: "An unexpected error occurred." });
});

// Importing this file in a test must not start a listening server.
if (require.main === module) {
    const port = Number(process.env.PORT || 3000);
    app.listen(port, () => {
        console.log(`Wiremit transfer service listening on http://localhost:${port}`);
    });
}

module.exports = { app, pool, amountToCents, calculateFee };
