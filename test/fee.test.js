const test = require("node:test");
const assert = require("node:assert/strict");
const { amountToCents, calculateFee } = require("../server");

// The first five cases are the examples supplied in the brief.
const feeCases = [
    [10, 2],
    [50, 2],
    [66.67, 2],
    [100, 3],
    [1000, 30],
    [66.83, 2],
    [66.84, 2.01],
    [67.50, 2.03],
    [83.50, 2.51],
    [99.99, 3]
];

for (const [amount, expectedFee] of feeCases) {
    test(`fee for $${amount.toFixed(2)} is $${expectedFee.toFixed(2)}`, () => {
        assert.equal(calculateFee(amount), expectedFee);
    });
}

for (const [amount, expectedCents] of [[10, 1000], [10.10, 1010], [66.67, 6667], [1000, 100000]]) {
    test(`converts $${amount.toFixed(2)} to ${expectedCents} cents`, () => {
        assert.equal(amountToCents(amount), expectedCents);
    });
}

const invalidTypes = [undefined, null, "100", "", true, {}, [], NaN, Infinity, -Infinity];

for (const [index, amount] of invalidTypes.entries()) {
    test(`rejects invalid amount type, case ${index + 1}`, () => {
        assert.throws(() => calculateFee(amount), {
            name: "TypeError",
            message: "Amount must be a finite number."
        });
    });
}

for (const amount of [-100, 0, 9.99, 1000.01]) {
    test(`rejects amount outside the allowed range: ${amount}`, () => {
        assert.throws(() => calculateFee(amount), {
            name: "RangeError",
            message: "Amount must be between 10 and 1000 USD."
        });
    });
}

for (const amount of [10.001, 66.671, 999.999]) {
    test(`rejects more than two decimal places: ${amount}`, () => {
        assert.throws(() => calculateFee(amount), {
            name: "RangeError",
            message: "Amount must have no more than two decimal places."
        });
    });
}
