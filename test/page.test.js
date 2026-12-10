const test = require("node:test");
const assert = require("node:assert/strict");
const request = require("supertest");
const { app, pool } = require("../server");

test("the EJS page renders saved people and escapes names instead of treating them as HTML", async (t) => {
    let queryNumber = 0;
    t.mock.method(pool, "query", async () => {
        queryNumber++;
        if (queryNumber === 1) {
            return { rows: [{ id: 1, name: "Alex <script>alert(1)</script>" }] };
        }
        return { rows: [{ id: 1, customer_id: 1, name: "Robin <img src=x onerror=alert(1)>" }] };
    });

    const response = await request(app).get("/");
    assert.equal(response.status, 200);
    assert.match(response.headers["content-type"], /text\/html/);
    assert.ok(response.text.includes("Alex &lt;script&gt;"));
    assert.ok(response.text.includes("Robin &lt;img"));
    assert.ok(!response.text.includes("<script>alert(1)</script>"));
    assert.ok(!response.text.includes("<img src=x onerror=alert(1)>"));
});
