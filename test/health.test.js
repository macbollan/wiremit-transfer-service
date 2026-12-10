const test = require("node:test");
const assert = require("node:assert/strict");
const request = require("supertest");
const { app, pool } = require("../server");

test("GET /health returns 200 when the database responds", async (t) => {
    const query = t.mock.method(pool, "query", async () => ({ rows: [{ result: 1 }] }));

    const response = await request(app).get("/health");

    assert.equal(response.status, 200);
    assert.deepEqual(response.body, { status: "ok" });
    assert.equal(query.mock.callCount(), 1);
    assert.equal(query.mock.calls[0].arguments[0], "SELECT 1");
});

test("GET /health returns 503 without exposing database details on failure", async (t) => {
    t.mock.method(pool, "query", async () => {
        const error = new Error("Internal connection details must not reach the response");
        error.code = "ECONNREFUSED";
        throw error;
    });
    t.mock.method(console, "error", () => {});

    const response = await request(app).get("/health");

    assert.equal(response.status, 503);
    assert.deepEqual(response.body, { error: "Database is unavailable." });
});
