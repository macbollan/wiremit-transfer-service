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

module.exports = { amountToCents, calculateFee };
