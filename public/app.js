const customerSelect = document.getElementById("customer");
const recipientSelect = document.getElementById("recipient");
const amountInput = document.getElementById("amount");
const statusFilter = document.getElementById("status-filter");
const form = document.getElementById("transfer-form");
const createButton = document.getElementById("create-button");
const refreshButton = document.getElementById("refresh-button");
const rows = document.getElementById("transfer-rows");
const notice = document.getElementById("notice");
const recipientOptions = Array.from(recipientSelect.options);
let historyRequest = 0;

function money(value) {
    return new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(Number(value));
}

function showNotice(message, isError = false) {
    notice.textContent = message;
    notice.className = isError ? "notice error" : "notice";
    notice.setAttribute("role", isError ? "alert" : "status");
    notice.hidden = false;
}

async function apiRequest(url, options = {}) {
    const response = await fetch(url, options);
    const body = await response.json();
    if (!response.ok) throw new Error(body.error || "The request could not be completed.");
    return body;
}

function updateRecipients() {
    const available = recipientOptions.filter(option => option.dataset.customerId === customerSelect.value);
    for (const option of recipientOptions) {
        option.hidden = option.dataset.customerId !== customerSelect.value;
        option.disabled = option.hidden;
    }
    recipientSelect.value = available.length ? available[0].value : "";
    createButton.disabled = available.length === 0;
    document.getElementById("recipient-help").textContent = available.length
        ? "Only this customer's saved recipients are available."
        : "This customer has no saved recipients.";
}

function updateQuote() {
    const valid = amountInput.value !== "" && amountInput.validity.valid;
    const cents = Math.round(Number(amountInput.value) * 100);
    // This is a preview. The API always calculates and saves the actual fee.
    const feeCents = Math.max(200, Math.round((cents * 3) / 100));
    document.getElementById("quote-amount").textContent = valid ? money(cents / 100) : "—";
    document.getElementById("quote-fee").textContent = valid ? money(feeCents / 100) : "—";
    document.getElementById("quote-total").textContent = valid ? money((cents + feeCents) / 100) : "—";
}

function tableMessage(message) {
    const row = document.createElement("tr");
    const cell = document.createElement("td");
    cell.colSpan = 6;
    cell.className = "empty-state";
    cell.textContent = message;
    row.append(cell);
    rows.replaceChildren(row);
}

function renderTransfers(transfers) {
    rows.replaceChildren();
    if (transfers.length === 0) {
        tableMessage("No transfers match this customer and status. Create a transfer to get started.");
        return;
    }

    for (const transfer of transfers) {
        const row = document.createElement("tr");
        const recipientCell = document.createElement("td");
        const name = document.createElement("strong");
        const recipient = recipientOptions.find(option => Number(option.value) === transfer.recipient_id);
        name.textContent = recipient ? recipient.textContent : `Recipient #${transfer.recipient_id}`;
        const date = document.createElement("small");
        date.textContent = `#${transfer.id} · ${new Date(transfer.created_at).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" })}`;
        recipientCell.append(name, date);
        row.append(recipientCell);

        for (const field of ["amount", "fee", "total"]) {
            const cell = document.createElement("td");
            cell.textContent = money(transfer[field]);
            if (field === "total") cell.className = "total-cell";
            row.append(cell);
        }

        const statusCell = document.createElement("td");
        const status = document.createElement("span");
        status.className = `status status-${transfer.status.toLowerCase()}`;
        status.textContent = transfer.status.charAt(0) + transfer.status.slice(1).toLowerCase();
        statusCell.append(status);
        row.append(statusCell);

        const actionCell = document.createElement("td");
        if (transfer.status === "PENDING") {
            const button = document.createElement("button");
            button.type = "button";
            button.className = "cancel-button";
            button.textContent = "Cancel";
            button.setAttribute("aria-label", `Cancel transfer ${transfer.id}`);
            button.addEventListener("click", () => cancelTransfer(transfer.id, button));
            actionCell.append(button);
        }
        row.append(actionCell);
        rows.append(row);
    }
}

async function loadHistory() {
    const requestId = ++historyRequest;
    if (!customerSelect.value) {
        tableMessage("No customers are available.");
        document.getElementById("history-count").textContent = "0 transfers";
        return;
    }
    refreshButton.disabled = true;
    tableMessage("Loading transfers…");
    try {
        let url = `/customers/${customerSelect.value}/transfers`;
        if (statusFilter.value) url += `?status=${encodeURIComponent(statusFilter.value)}`;
        const transfers = await apiRequest(url);
        // Ignore an older response if the customer or filter changed meanwhile.
        if (requestId !== historyRequest) return;
        renderTransfers(transfers);
        document.getElementById("history-count").textContent = `${transfers.length} transfer${transfers.length === 1 ? "" : "s"}`;
    } catch (err) {
        if (requestId !== historyRequest) return;
        tableMessage("Transfers could not be loaded. Use Refresh to try again.");
        document.getElementById("history-count").textContent = "History unavailable";
        showNotice(err.message, true);
    } finally {
        if (requestId === historyRequest) refreshButton.disabled = false;
    }
}

async function checkConnection() {
    const connection = document.getElementById("connection");
    try {
        await apiRequest("/health");
        connection.textContent = "● Service online";
        connection.className = "connection online";
    } catch (err) {
        connection.textContent = "● Service unavailable";
        connection.className = "connection offline";
    }
}

form.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (createButton.disabled) return;
    createButton.disabled = true;
    customerSelect.disabled = true;
    createButton.textContent = "Creating transfer…";
    notice.hidden = true;
    try {
        const transfer = await apiRequest("/transfers", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
                customerId: Number(customerSelect.value),
                recipientId: Number(recipientSelect.value),
                amount: amountInput.value === "" ? null : Number(amountInput.value)
            })
        });
        showNotice(`Transfer #${transfer.id} created. Total: ${money(transfer.total)}, including a ${money(transfer.fee)} fee.`);
        statusFilter.value = "";
        await loadHistory();
    } catch (err) {
        showNotice(err.message, true);
    } finally {
        createButton.disabled = false;
        customerSelect.disabled = false;
        createButton.textContent = "Create transfer ↗";
    }
});

async function cancelTransfer(id, button) {
    button.disabled = true;
    button.textContent = "Cancelling…";
    try {
        await apiRequest(`/transfers/${id}/cancel`, { method: "PATCH" });
        showNotice(`Transfer #${id} cancelled.`);
        await loadHistory();
    } catch (err) {
        showNotice(err.message, true);
        button.disabled = false;
        button.textContent = "Cancel";
        await loadHistory();
    }
}

customerSelect.addEventListener("change", () => {
    notice.hidden = true;
    updateRecipients();
    loadHistory();
});
amountInput.addEventListener("input", updateQuote);
statusFilter.addEventListener("change", loadHistory);
refreshButton.addEventListener("click", () => { loadHistory(); checkConnection(); });

updateRecipients();
updateQuote();
loadHistory();
checkConnection();
