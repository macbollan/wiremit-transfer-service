# Wiremit Transfer Service

A small USD transfer service built with Node.js, Express, PostgreSQL, and EJS. Customers can create transfers to saved recipients, view their history, and cancel pending transfers. This is a demonstration with fictional data; it does not move real money.

## Approach

The app uses Express and EJS, with PostgreSQL accessed through the pg driver. The main focus is a tested API with clear validation and database rules, backed by a small web interface. Application setup, database access, helper functions, and routes are kept in server.js. Templates, browser assets, SQL, and tests have their own folders or files.

## Quick start with Docker

Install Docker Desktop with the WSL 2 backend and leave the engine running. You do not need to install Node.js or PostgreSQL separately for this path.

From the repository folder, create your local settings **only if you do not already have .env**:

```powershell
Copy-Item .env.example .env
```

Replace the example password in .env with a local development password. Keep an existing .env. It is ignored by Git and excluded from the Docker build.

Stop any locally running `npm start` process so port 3000 is free, then run:

```powershell
docker compose up --build -d --wait
```

Open [the dashboard](http://localhost:3000) or [the health endpoint](http://localhost:3000/health). The first build downloads images and installs dependencies, so it takes longer.

Compose waits for PostgreSQL to become healthy before starting the API. A new database automatically loads schema.sql and seed.sql: 3 customers, 4 recipients, and 10 transfers with mixed statuses and relative dates. The named volume preserves records across restarts. Initialization scripts run only when that volume is empty.

Useful commands:

```powershell
docker compose ps
docker compose logs api
docker compose down
```

The last command stops and removes containers while keeping database data.

Inside Docker, the API connects to host `db`, port 5432. On your computer, PORT defaults to 3000 and DB_PORT to 5432. Change those host ports in .env if needed; the internal container ports stay the same. The API image runs as the non-root node user and contains production dependencies only.

## Run with local Node.js

Use Node.js 24 or later, with .env configured as above:

```powershell
docker compose stop api
docker compose up -d --wait db
npm ci
npm start
```

DB_HOST defaults to 127.0.0.1. Database name, username, and password use POSTGRES_DB, POSTGRES_USER, and POSTGRES_PASSWORD. PORT controls the local API port. Press Ctrl+C to stop Node; restart it after code changes.

## Tests and CI

After `npm ci`:

```powershell
npm test
npm run test:integration
```

- `npm test` runs fee, request, and EJS escaping tests without a database. Request tests use controlled database responses.
- `npm run test:integration` needs PostgreSQL. It creates a uniquely named test database, loads the real SQL files, exercises the API, and removes that database in cleanup. The configured user needs database-creation permission, which the local Docker setup provides. Development records are untouched.
- Integration checks include fee examples, invalid requests leaving no records, ordering, filters, and two simultaneous cancellation requests.

[GitHub Actions](https://github.com/macbollan/wiremit-transfer-service/actions) runs on pushes and pull requests. It installs dependencies, runs request tests, builds and starts the Compose stack, and runs the integration suite. Failure logs are collected and the disposable CI containers and volumes are removed. CI uses fictional test credentials and needs no repository secrets.

## Web interface

Choose a customer, select one of their saved recipients, and enter an amount. The page calls the API to create the transfer and reload its history. Pending transfers have a Cancel button. Status filters and an empty-history state are included.

Try an amount of 5 to see the API's validation message. The browser shows an estimated fee; the server always calculates the saved fee, total, and initial status. Names are escaped in EJS and inserted using textContent in the browser. Assets are local, with no external CDN.

## API

| Method | Path | Result |
| --- | --- | --- |
| GET | /health | 200 with `{"status":"ok"}`, or 503 when the database query fails |
| POST | /transfers | 201 with a newly created PENDING transfer; 400 for invalid input |
| GET | /transfers/:id | One transfer, or 404 |
| PATCH | /transfers/:id/cancel | Cancel a PENDING transfer; 409 for another status; 404 if missing |
| GET | /customers/:id/transfers | Newest first, with optional ?status=PENDING |

Create with JSON such as `{"customerId":1,"recipientId":1,"amount":100}`. The server ignores client-supplied fee, total, and status fields.

Request IDs and amounts are JSON numbers. IDs are positive integers within PostgreSQL's INTEGER range. Response fields use database names such as customer_id and created_at. Money is returned as decimal strings, such as "100.00", and timestamps use ISO 8601.

Invalid IDs, amounts, or status filters return 400 with a JSON error message. An unknown customer's history returns 404; an existing customer with no matching transfers gets an empty array. Status filters are case-sensitive. Unexpected failures return a generic 500 response without database details.

## Database and reporting

schema.sql defines the tables, keys, checks, and indexes. seed.sql adds fictional sample records. Run the three reports:

```powershell
docker compose exec db sh -c 'psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" -v ON_ERROR_STOP=1 -f /reports/queries.sql'
```

queries.sql lists pending transfers older than one hour with both names, totals amounts and fees per customer for this month, and lists customers with no transfers.

The combined recipient/customer foreign key enforces ownership. Checks enforce the amount range, fee, total, and allowed statuses. NUMERIC(12, 2) stores exact decimal USD amounts, while TIMESTAMPTZ records unambiguous times. Indexes support customer history and the pending-transfer report.

## Fee rules and assumptions

- Amounts are between $10.00 and $1,000.00, inclusive, with at most two decimal places. Numeric strings and extra decimal places are rejected.
- The fee is 3%, rounded to cents with half cents rounded up, with a $2.00 minimum. The customer pays amount plus fee.
- JavaScript calculates in integer cents. For $67.50, 3% is 202.5 cents, rounded to 203 cents: a $2.03 fee. The PostgreSQL constraint uses the same rule.
- The original fee function used 30%, compared instead of assigning the minimum, and rounded to whole dollars. All three problems are fixed and tested.
- New transfers are PENDING. Only PENDING transfers can be cancelled. Allowed statuses are PENDING, PAID, FAILED, and CANCELLED.
- Monthly reports use UTC and include all statuses, ordered by total amount descending. Customers without activity that month are omitted.
- "Never sent a transfer" means no transfer records of any status.
- Authentication and payment processing are outside this demo's scope. Supplied customer IDs do not prove identity. There is no payment-completion endpoint.

## What I would improve next

Add authentication and authorization, idempotency for retried creation requests, and pagination for long histories. A real payment integration would also need controlled status transitions, audit records, and reconciliation.
