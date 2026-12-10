const express = require("express");
const { Pool } = require("pg");
require("dotenv").config({ quiet: true });

const app = express();
app.use(express.json());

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

// Importing this file in a test must not start a listening server.
if (require.main === module) {
    const port = Number(process.env.PORT || 3000);
    app.listen(port, () => {
        console.log(`Wiremit transfer service listening on http://localhost:${port}`);
    });
}

module.exports = { app, pool, amountToCents, calculateFee };
