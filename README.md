# Wiremit Transfer Service

A small transfer service for the Wiremit Graduate Trainee practical. Customers can create transfers to their saved recipients, view their transfers, and cancel transfers that are still pending.

## Current progress

The PostgreSQL schema, sample data, reporting queries, fee calculation, and Express health endpoint are implemented. Fee and health tests are included. Docker Compose currently starts the database only; transfer endpoints, the API container, and CI are still to come.

## Planned stack

- Node.js and Express, using CommonJS modules.
- Application setup, helper functions, database access, and routes kept in `server.js`, with tests in `test/`.
- PostgreSQL, accessed through the `pg` driver and parameterized SQL queries.
- Node's built-in test runner and Supertest.
- Docker Compose for the application and database.
- GitHub Actions to run the tests on pushes.
- A small EJS interface if time remains after the required tasks work.

I chose Node.js and Express because they are familiar to me. My focus is a clear, tested API, with a simple web interface if time allows.

## Transfer rules

- All transfers use USD.
- Transfer amounts must be between $10.00 and $1,000.00, inclusive.
- The fee is 3% of the transfer amount, with a minimum of $2.00.
- The total is the transfer amount plus the fee.
- A recipient must belong to the customer creating the transfer.
- New transfers start as `PENDING`.
- Only `PENDING` transfers can be cancelled.
- Allowed statuses are `PENDING`, `PAID`, `FAILED`, and `CANCELLED`.

## Implementation plan

1. Create `schema.sql`, sample data, and the three reporting queries in `queries.sql`.
2. Implement the fee calculation and test the examples in the brief.
3. Build the health and transfer endpoints, with validation and automated tests.
4. Add the Dockerfile, `docker-compose.yml`, `.env.example`, and CI workflow.
5. Add an EJS demo page if time permits.
6. Verify startup from a clean database and finish the README and demo notes.

## API to implement

| Method | Path | Purpose |
| --- | --- | --- |
| GET | `/health` | Check that the service can reach the database. |
| POST | `/transfers` | Validate and create a pending transfer. |
| GET | `/transfers/:id` | Retrieve a transfer. |
| PATCH | `/transfers/:id/cancel` | Cancel a pending transfer. |
| GET | `/customers/:id/transfers` | List transfers newest first, with an optional status filter. |

## Scope and assumptions

- This is a demonstration service. It records transfers without moving real money.
- Sample records will be fictional. No real customer data or credentials belong in this repository.
- Authentication is outside the requested scope. Customer IDs supplied in requests are not proof of identity; a production service would need authentication and authorization.
- Money is stored as exact decimal USD values with two decimal places. Fees are rounded to the nearest cent, with half cents rounded up, and have a $2.00 minimum.
- The fee function accepts numeric amounts with at most two decimal places. Numeric strings and amounts with extra decimal places are rejected rather than silently converted or rounded.
- Calendar-month reporting uses UTC. The monthly report includes all statuses and customers with transfers during that month, ordered by total amount descending.
- "Never sent a transfer" means no transfer records of any status.

## Run the database

Install Docker Desktop with the WSL 2 backend and leave its engine running. PostgreSQL does not need a separate installation.

From the repository folder in PowerShell:

```powershell
Copy-Item .env.example .env
```

Edit `.env` and replace the example password with a local development password. This file is ignored by Git. Then start PostgreSQL:

```powershell
docker compose up -d --wait db
```

On the first startup, PostgreSQL loads `schema.sql` and then `seed.sql`. The seed contains 3 fictional customers, 4 recipients, and 10 transfers covering all four statuses. Dates are relative to startup so the reports remain useful.

Run all three reports:

```powershell
docker compose exec db sh -c 'psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" -v ON_ERROR_STOP=1 -f /reports/queries.sql'
```

Open an interactive SQL prompt:

```powershell
docker compose exec db sh -c 'psql -U "$POSTGRES_USER" -d "$POSTGRES_DB"'
```

Type `\q` to leave the SQL prompt. Stop the database while keeping its data:

```powershell
docker compose stop db
```

The named volume keeps data across restarts. Initialization scripts run only when that volume is empty; editing a script does not update an existing database automatically. We will add schema changes deliberately as the service develops.

## Database decisions

- Identity primary keys give each record an automatically generated integer ID.
- Foreign keys prevent transfers from pointing to missing customers or recipients. A combined recipient/customer foreign key also prevents sending to another customer's recipient.
- `NUMERIC(12, 2)` stores money exactly, avoiding floating-point storage errors.
- Database checks enforce the amount range, fee, total, and allowed statuses even when SQL is run directly.
- `TIMESTAMPTZ` stores an unambiguous point in time. Indexes support customer history and the pending-transfer report.

PostgreSQL references: [constraints](https://www.postgresql.org/docs/17/ddl-constraints.html) and the [official Docker image](https://hub.docker.com/_/postgres).

## Run the API locally

Use Node.js 24 or later. Set up `.env` and start the database as described above. From the repository folder:

```powershell
npm ci
npm start
```

Open `http://localhost:3000/health`. A successful database query returns HTTP 200 with `{"status":"ok"}`. If PostgreSQL cannot be reached, it returns HTTP 503 with `{"error":"Database is unavailable."}`. Connection attempts and health queries have three-second timeouts.

`DB_HOST` defaults to `127.0.0.1`, `DB_PORT` to `5432`, and `PORT` to `3000`. The PostgreSQL database, username, and password come from the same environment variables used by Compose. Existing local `.env` files can keep using those defaults.

Only `/health` is implemented at this stage. Press Ctrl+C in the terminal to stop the API.

## Run the tests

After `npm ci`, run:

```powershell
npm test
```

Tests use Node's built-in test runner and Supertest. The fee tests cover all five examples in the brief, rounding boundaries, conversion to cents, and invalid input. The health tests replace the database query with controlled responses to exercise HTTP 200 and 503, so `npm test` does not require a running database. A live database check can be performed by starting the service and visiting `/health`.

## Fee calculation

`server.js` contains the Express setup, database pool, health route, and fee functions. It exports the application and pool for tests, along with these two CommonJS functions:

- `amountToCents(amount)` validates the amount and converts it to integer cents.
- `calculateFee(amount)` calculates 3% in cents, rounds half cents up, applies the 200-cent minimum, and returns the fee in USD.

The conversion reads the decimal digits rather than multiplying a decimal amount by 100. Calculations then use small integer values until the final conversion back to USD. For example, $67.50 becomes 6750 cents; 3% is 202.5 cents, rounded to 203 cents, so the fee is $2.03. This matches the rounding rule in the PostgreSQL constraint.

The original function used 30% instead of 3%, compared the minimum fee instead of assigning it, and rounded to whole dollars. This version fixes those three problems and validates its input.

## Next steps

Add the transfer endpoints and their tests, reusing the fee calculation when creating transfers. Then add the API container and CI workflow.
