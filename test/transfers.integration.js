const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const path = require("node:path");
const request = require("supertest");
const { Pool } = require("pg");
require("dotenv").config({ quiet: true });

test("transfer endpoints work against PostgreSQL", async (t) => {
    const admin = new Pool({
        host: process.env.DB_HOST || "127.0.0.1",
        port: Number(process.env.DB_PORT || 5432),
        database: process.env.POSTGRES_DB || "wiremit",
        user: process.env.POSTGRES_USER || "wiremit",
        password: process.env.POSTGRES_PASSWORD,
        connectionTimeoutMillis: 3000
    });

    // A unique test database keeps the development database and its data untouched.
    const databaseName = `wiremit_test_${process.pid}_${Date.now()}`;
    let databaseCreated = false;
    let pool;

    try {
        await admin.query(`CREATE DATABASE "${databaseName}"`);
        databaseCreated = true;
        process.env.POSTGRES_DB = databaseName;
        const server = require("../server");
        const app = server.app;
        pool = server.pool;

        for (const filename of ["schema.sql", "seed.sql"]) {
            const sql = await fs.readFile(path.join(__dirname, "..", filename), "utf8");
            await pool.query(sql);
        }

        await t.test("renders the EJS page with saved people and serves its local assets", async () => {
            const page = await request(app).get("/");
            assert.equal(page.status, 200);
            assert.ok(page.text.includes("Alex Moyo"));
            assert.ok(page.text.includes("Robin Moyo"));
            assert.equal((await request(app).get("/styles.css")).status, 200);
            assert.equal((await request(app).get("/app.js")).status, 200);
        });

        let createdTransfer;
        for (const [amount, fee, total] of [
            [10, "2.00", "12.00"],
            [50, "2.00", "52.00"],
            [66.67, "2.00", "68.67"],
            [67.50, "2.03", "69.53"],
            [100, "3.00", "103.00"],
            [1000, "30.00", "1030.00"]
        ]) {
            await t.test(`creates a $${amount.toFixed(2)} transfer with the correct fee and total`, async () => {
                const response = await request(app).post("/transfers").send({
                    customerId: 1, recipientId: 1, amount,
                    fee: 0, total: 0, status: "PAID"
                });
                assert.equal(response.status, 201);
                assert.equal(response.body.amount, amount.toFixed(2));
                assert.equal(response.body.fee, fee);
                assert.equal(response.body.total, total);
                assert.equal(response.body.status, "PENDING");
                assert.equal(response.body.customer_id, 1);
                assert.equal(response.body.recipient_id, 1);
                assert.ok(Number.isFinite(Date.parse(response.body.created_at)));
                createdTransfer = response.body;
            });
        }

        const invalidRequests = [
            ["missing customer", { customerId: 999, recipientId: 1, amount: 100 }],
            ["another customer's recipient", { customerId: 1, recipientId: 3, amount: 100 }],
            ["missing recipient", { customerId: 1, recipientId: 999, amount: 100 }],
            ["amount below minimum", { customerId: 1, recipientId: 1, amount: 9.99 }],
            ["amount above maximum", { customerId: 1, recipientId: 1, amount: 1000.01 }],
            ["extra decimal places", { customerId: 1, recipientId: 1, amount: 10.001 }]
        ];

        for (const [description, body] of invalidRequests) {
            await t.test(`rejects ${description} without creating a transfer`, async () => {
                const response = await request(app).post("/transfers").send(body);
                assert.equal(response.status, 400);
                assert.equal(typeof response.body.error, "string");
                const count = await pool.query("SELECT COUNT(*)::int AS count FROM transfers");
                assert.equal(count.rows[0].count, 16);
            });
        }

        await t.test("retrieves a persisted transfer", async () => {
            const response = await request(app).get(`/transfers/${createdTransfer.id}`);
            assert.equal(response.status, 200);
            assert.deepEqual(response.body, createdTransfer);
        });

        await t.test("returns 404 for a missing transfer", async () => {
            const response = await request(app).get("/transfers/2147483647");
            assert.equal(response.status, 404);
        });

        await t.test("lists only this customer's transfers, newest first, with stable date ties", async () => {
            const response = await request(app).get("/customers/1/transfers");
            assert.equal(response.status, 200);
            assert.equal(response.body.length, 11);
            assert.ok(response.body.every((row) => row.customer_id === 1));
            assert.equal(response.body[0].id, createdTransfer.id);
            for (let index = 1; index < response.body.length; index++) {
                const previous = response.body[index - 1];
                const current = response.body[index];
                const previousTime = Date.parse(previous.created_at);
                const currentTime = Date.parse(current.created_at);
                assert.ok(previousTime > currentTime || (previousTime === currentTime && previous.id > current.id));
            }
        });

        await t.test("filters by status without returning other transfers", async () => {
            const response = await request(app).get("/customers/1/transfers?status=PAID");
            assert.equal(response.status, 200);
            assert.deepEqual(response.body.map((row) => row.id).sort((a, b) => a - b), [2, 5]);
            assert.ok(response.body.every((row) => row.status === "PAID"));
        });

        await t.test("returns an empty history for a customer with no transfers", async () => {
            const response = await request(app).get("/customers/3/transfers");
            assert.equal(response.status, 200);
            assert.deepEqual(response.body, []);
        });

        await t.test("returns 404 for an unknown customer's history", async () => {
            const response = await request(app).get("/customers/999/transfers");
            assert.equal(response.status, 404);
        });

        await t.test("only one of two simultaneous cancellation requests succeeds", async () => {
            const url = `/transfers/${createdTransfer.id}/cancel`;
            const responses = await Promise.all([request(app).patch(url), request(app).patch(url)]);
            assert.deepEqual(responses.map((response) => response.status).sort(), [200, 409]);
            const saved = await request(app).get(`/transfers/${createdTransfer.id}`);
            assert.equal(saved.body.status, "CANCELLED");
        });

        for (const [id, status] of [[2, "PAID"], [3, "FAILED"], [4, "CANCELLED"]]) {
            await t.test(`does not cancel or change a ${status} transfer`, async () => {
                const response = await request(app).patch(`/transfers/${id}/cancel`);
                assert.equal(response.status, 409);
                const saved = await request(app).get(`/transfers/${id}`);
                assert.equal(saved.body.status, status);
            });
        }

        await t.test("returns 404 when cancelling a missing transfer", async () => {
            const response = await request(app).patch("/transfers/2147483647/cancel");
            assert.equal(response.status, 404);
        });
    } finally {
        if (pool) await pool.end();
        try {
            if (databaseCreated) await admin.query(`DROP DATABASE "${databaseName}"`);
        } finally {
            await admin.end();
        }
    }
});
