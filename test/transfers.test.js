const test = require("node:test");
const assert = require("node:assert/strict");
const request = require("supertest");
const { app, pool } = require("../server");

const transfer = {
    id: 11, customer_id: 1, recipient_id: 1,
    amount: "100.00", fee: "3.00", total: "103.00", status: "PENDING",
    created_at: "2026-12-10T08:00:00.000Z"
};

// Supply one result per expected database query, without needing PostgreSQL.
function mockQueries(t, results) {
    let index = 0;
    return t.mock.method(pool, "query", async () => {
        const result = results[index++];
        assert.notEqual(result, undefined, "Unexpected database query");
        if (result instanceof Error) throw result;
        return { rows: result };
    });
}

test("POST /transfers calculates money and ignores client-supplied fee and status", async (t) => {
    const query = mockQueries(t, [[{ id: 1 }], [{ id: 1 }], [transfer]]);
    const response = await request(app).post("/transfers").send({
        customerId: 1, recipientId: 1, amount: 100,
        fee: 0, total: 0, status: "PAID"
    });

    assert.equal(response.status, 201);
    assert.deepEqual(response.body, transfer);
    assert.deepEqual(query.mock.calls[2].arguments[1], [1, 1, 100, 3, 103]);
});

for (const id of [0, -1, 1.5, "1", null, 2147483648]) {
    test(`POST /transfers rejects invalid customer ID ${JSON.stringify(id)}`, async (t) => {
        const query = mockQueries(t, []);
        const response = await request(app).post("/transfers").send({ customerId: id, recipientId: 1, amount: 100 });
        assert.equal(response.status, 400);
        assert.equal(query.mock.callCount(), 0);
    });
}

test("POST /transfers rejects an invalid recipient ID", async (t) => {
    const query = mockQueries(t, []);
    const response = await request(app).post("/transfers").send({ customerId: 1, recipientId: "1", amount: 100 });
    assert.equal(response.status, 400);
    assert.equal(query.mock.callCount(), 0);
});

for (const amount of [9.99, 1000.01, 10.001, "100", null]) {
    test(`POST /transfers rejects invalid amount ${JSON.stringify(amount)}`, async (t) => {
        const query = mockQueries(t, []);
        const response = await request(app).post("/transfers").send({ customerId: 1, recipientId: 1, amount });
        assert.equal(response.status, 400);
        assert.equal(typeof response.body.error, "string");
        assert.equal(query.mock.callCount(), 0);
    });
}

test("POST /transfers rejects a missing request body", async (t) => {
    const query = mockQueries(t, []);
    const response = await request(app).post("/transfers");
    assert.equal(response.status, 400);
    assert.equal(query.mock.callCount(), 0);
});

test("POST /transfers rejects malformed JSON", async (t) => {
    mockQueries(t, []);
    const response = await request(app).post("/transfers").set("Content-Type", "application/json").send('{"amount":');
    assert.equal(response.status, 400);
    assert.deepEqual(response.body, { error: "Request body must be valid JSON." });
});

test("POST /transfers rejects an oversized JSON body", async (t) => {
    mockQueries(t, []);
    const response = await request(app).post("/transfers").send({ padding: "x".repeat(110 * 1024) });
    assert.equal(response.status, 413);
    assert.deepEqual(response.body, { error: "Request body is too large." });
});

test("POST /transfers rejects a missing customer", async (t) => {
    const query = mockQueries(t, [[]]);
    const response = await request(app).post("/transfers").send({ customerId: 999, recipientId: 1, amount: 100 });
    assert.equal(response.status, 400);
    assert.deepEqual(response.body, { error: "Customer does not exist." });
    assert.equal(query.mock.callCount(), 1);
});

test("POST /transfers rejects an unavailable recipient without inserting", async (t) => {
    const query = mockQueries(t, [[{ id: 1 }], []]);
    const response = await request(app).post("/transfers").send({ customerId: 1, recipientId: 3, amount: 100 });
    assert.equal(response.status, 400);
    assert.match(response.body.error, /does not belong/);
    assert.equal(query.mock.callCount(), 2);
    assert.deepEqual(query.mock.calls[1].arguments[1], [3, 1]);
});

test("POST /transfers handles a foreign key change between validation and insert", async (t) => {
    const error = new Error("Foreign key violation");
    error.code = "23503";
    mockQueries(t, [[{ id: 1 }], [{ id: 1 }], error]);
    const response = await request(app).post("/transfers").send({ customerId: 1, recipientId: 1, amount: 100 });
    assert.equal(response.status, 400);
    assert.deepEqual(response.body, { error: "Customer or recipient is no longer valid." });
});

test("GET /transfers/:id returns an existing transfer", async (t) => {
    mockQueries(t, [[transfer]]);
    const response = await request(app).get("/transfers/11");
    assert.equal(response.status, 200);
    assert.deepEqual(response.body, transfer);
});

test("GET /transfers/:id returns 404 for a missing transfer", async (t) => {
    mockQueries(t, [[]]);
    const response = await request(app).get("/transfers/999");
    assert.equal(response.status, 404);
    assert.deepEqual(response.body, { error: "Transfer not found." });
});

for (const id of ["0", "-1", "1.5", "abc", "2147483648", "1 OR 1=1"]) {
    test(`GET /transfers/:id rejects invalid path ID ${id}`, async (t) => {
        const query = mockQueries(t, []);
        const response = await request(app).get(`/transfers/${encodeURIComponent(id)}`);
        assert.equal(response.status, 400);
        assert.equal(query.mock.callCount(), 0);
    });
}

test("PATCH /transfers/:id/cancel cancels a pending transfer", async (t) => {
    mockQueries(t, [[{ ...transfer, status: "CANCELLED" }]]);
    const response = await request(app).patch("/transfers/11/cancel");
    assert.equal(response.status, 200);
    assert.equal(response.body.status, "CANCELLED");
});

test("PATCH /transfers/:id/cancel returns 409 for a non-pending transfer", async (t) => {
    mockQueries(t, [[], [{ id: 11 }]]);
    const response = await request(app).patch("/transfers/11/cancel");
    assert.equal(response.status, 409);
    assert.deepEqual(response.body, { error: "Only PENDING transfers can be cancelled." });
});

test("PATCH /transfers/:id/cancel returns 404 for a missing transfer", async (t) => {
    mockQueries(t, [[], []]);
    const response = await request(app).patch("/transfers/999/cancel");
    assert.equal(response.status, 404);
});

test("PATCH /transfers/:id/cancel rejects an invalid ID", async (t) => {
    const query = mockQueries(t, []);
    const response = await request(app).patch("/transfers/abc/cancel");
    assert.equal(response.status, 400);
    assert.equal(query.mock.callCount(), 0);
});

test("GET /customers/:id/transfers returns a customer's history", async (t) => {
    const query = mockQueries(t, [[{ id: 1 }], [transfer]]);
    const response = await request(app).get("/customers/1/transfers");
    assert.equal(response.status, 200);
    assert.deepEqual(response.body, [transfer]);
    assert.deepEqual(query.mock.calls[1].arguments[1], [1]);
});

test("GET /customers/:id/transfers passes the status filter as a SQL parameter", async (t) => {
    const query = mockQueries(t, [[{ id: 1 }], [transfer]]);
    const response = await request(app).get("/customers/1/transfers?status=PENDING");
    assert.equal(response.status, 200);
    assert.deepEqual(response.body, [transfer]);
    assert.deepEqual(query.mock.calls[1].arguments[1], [1, "PENDING"]);
});

for (const suffix of ["status=UNKNOWN", "status=pending", "status=", "status=PAID&status=FAILED", "status=PENDING%27%20OR%201%3D1"]) {
    test(`GET /customers/:id/transfers rejects filter ${suffix}`, async (t) => {
        const query = mockQueries(t, []);
        const response = await request(app).get(`/customers/1/transfers?${suffix}`);
        assert.equal(response.status, 400);
        assert.equal(query.mock.callCount(), 0);
    });
}

test("GET /customers/:id/transfers returns 404 for a missing customer", async (t) => {
    mockQueries(t, [[]]);
    const response = await request(app).get("/customers/999/transfers");
    assert.equal(response.status, 404);
});

test("GET /customers/:id/transfers returns an empty array for an empty history", async (t) => {
    mockQueries(t, [[{ id: 3 }], []]);
    const response = await request(app).get("/customers/3/transfers");
    assert.equal(response.status, 200);
    assert.deepEqual(response.body, []);
});

test("GET /customers/:id/transfers rejects an invalid customer ID", async (t) => {
    mockQueries(t, []);
    const response = await request(app).get("/customers/abc/transfers");
    assert.equal(response.status, 400);
});

test("database failures return a generic JSON error", async (t) => {
    const error = new Error("Private database connection details");
    error.code = "ECONNREFUSED";
    mockQueries(t, [error]);
    t.mock.method(console, "error", () => {});
    const response = await request(app).get("/transfers/11");
    assert.equal(response.status, 500);
    assert.deepEqual(response.body, { error: "An unexpected error occurred." });
});

test("unknown routes return a JSON 404", async () => {
    const response = await request(app).get("/unknown");
    assert.equal(response.status, 404);
    assert.deepEqual(response.body, { error: "Route not found." });
});
