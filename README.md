# Wiremit Transfer Service

A small transfer service for the Wiremit Graduate Trainee practical. Customers can create transfers to their saved recipients, view their transfers, and cancel transfers that are still pending.

## Current progress

The database, reports, fee calculation, all five API endpoints, and a small EJS interface are implemented. Docker Compose runs the API and PostgreSQL together. Unit/request tests, PostgreSQL integration tests, and a GitHub Actions workflow are included.

## Stack

- Node.js and Express, using CommonJS modules.
- Application setup, helper functions, database access, and routes kept in `server.js`, with tests in `test/`.
- PostgreSQL, accessed through the `pg` driver and parameterized SQL queries.
- Node's built-in test runner and Supertest.
- Docker Compose for the application and database.
- GitHub Actions to run the tests on pushes.
- EJS templates, local CSS, and plain browser JavaScript for the demo interface.

I chose Node.js, Express, and EJS because they are familiar to me. My focus is a clear, tested API, with a small web interface to make the transfer flow easy to demonstrate.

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

## API

| Method | Path | Purpose |
| --- | --- | --- |
| GET | `/health` | Check that the service can reach the database. |
| POST | `/transfers` | Validate and create a pending transfer. |
| GET | `/transfers/:id` | Retrieve a transfer. |
| PATCH | `/transfers/:id/cancel` | Cancel a pending transfer. |
| GET | `/customers/:id/transfers` | List transfers newest first, with an optional status filter. |

Creation returns HTTP 201. Invalid input returns 400, missing transfers return 404, and cancelling a transfer that is not `PENDING` returns 409. Customer history returns 404 for an unknown customer, or an empty array for an existing customer with no matching transfers. Status filters are case-sensitive.

Request IDs and amounts must be JSON numbers. IDs must be positive integers that fit PostgreSQL's `INTEGER` type. Transfer responses use database field names such as `customer_id` and `created_at`. Money values are returned as decimal strings, such as `"100.00"`, preserving PostgreSQL's exact representation. Timestamps use ISO 8601.

## Scope and assumptions

- This is a demonstration service. It records transfers without moving real money.
- Sample records will be fictional. No real customer data or credentials belong in this repository.
- Authentication is outside the requested scope. Customer IDs supplied in requests are not proof of identity; a production service would need authentication and authorization.
- Money is stored as exact decimal USD values with two decimal places. Fees are rounded to the nearest cent, with half cents rounded up, and have a $2.00 minimum.
- The fee function accepts numeric amounts with at most two decimal places. Numeric strings and amounts with extra decimal places are rejected rather than silently converted or rounded.
- Calendar-month reporting uses UTC. The monthly report includes all statuses and customers with transfers during that month, ordered by total amount descending.
- "Never sent a transfer" means no transfer records of any status.

## Start everything with Docker

Install Docker Desktop with the WSL 2 backend and leave its engine running. PostgreSQL does not need a separate installation.

From the repository folder in PowerShell, create `.env` if you do not have one yet. Keep an existing `.env`:

```powershell
Copy-Item .env.example .env
```

Edit `.env` and replace the example password with a local development password. This file is ignored by Git and excluded from the Docker build context.

Stop any API process started with `npm start` so port 3000 is available. Then build and start both services:

```powershell
docker compose up --build -d --wait
```

Open `http://localhost:3000` for the web page, or `/health` for the health response. The API waits for PostgreSQL's health check before starting. Both services have health checks, and `--wait` waits for them to become healthy. No local Node.js or PostgreSQL installation is needed for this Docker path.

The first run downloads the base images and installs application dependencies, so it takes longer. Later builds reuse unchanged dependency layers. `Dockerfile` uses Node.js 24, installs production dependencies from the lockfile, and runs the API as the non-root `node` user.

Inside the Compose network, the API reaches PostgreSQL using the service name `db`, on port 5432. On your computer, the defaults are API port 3000 and database port 5432. Change `PORT` or `DB_PORT` in `.env` if those host ports are in use; the internal ports stay the same.

Check status or read logs:

```powershell
docker compose ps
docker compose logs api
```

Stop and remove the containers while keeping database data:

```powershell
docker compose down
```

To run only PostgreSQL while developing with `npm start`:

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

Use Node.js 24 or later. Set up `.env` and start only the database as described above. If the API container is running, first stop it with `docker compose stop api`. From the repository folder:

```powershell
npm ci
npm start
```

Open `http://localhost:3000/health`. A successful database query returns HTTP 200 with `{"status":"ok"}`. If PostgreSQL cannot be reached, it returns HTTP 503 with `{"error":"Database is unavailable."}`. Connection attempts and health queries have three-second timeouts.

`DB_HOST` defaults to `127.0.0.1`, `DB_PORT` to `5432`, and `PORT` to `3000`. The PostgreSQL database, username, and password come from the same environment variables used by Compose. Existing local `.env` files can keep using those defaults.

Press Ctrl+C in the terminal to stop the API. After changing `server.js`, restart the process to load the changes.

## Use the web page

At `http://localhost:3000`, choose a customer. The recipient dropdown shows only that customer's saved recipients. Enter an amount and choose **Create transfer**. The page shows the saved total and refreshes the history.

Use the status filter to narrow the history, **Refresh** to reload it, or **Cancel** on a pending transfer. To demonstrate validation, try an amount of `5`; the API's error message appears on the page. Customers with no transfers get an empty-history message.

The browser's fee estimate is a preview; the API calculates the authoritative fee and total. The page renders names with EJS escaping, and browser-created table cells use `textContent`. CSS and JavaScript are served locally, without a frontend framework or external CDN.

`server.js` contains the page route and database queries. `views/index.ejs` contains the HTML, `public/styles.css` the styling, and `public/app.js` the browser events and API calls.

## Try a transfer from PowerShell

With the service running, open a second PowerShell terminal:

```powershell
$transfer = Invoke-RestMethod -Method Post -Uri 'http://localhost:3000/transfers' -ContentType 'application/json' -Body '{"customerId":1,"recipientId":1,"amount":100}'
$transfer

Invoke-RestMethod -Uri "http://localhost:3000/transfers/$($transfer.id)"
Invoke-RestMethod -Method Patch -Uri "http://localhost:3000/transfers/$($transfer.id)/cancel"
Invoke-RestMethod -Uri 'http://localhost:3000/customers/1/transfers?status=CANCELLED'
```

The new transfer has a $3.00 fee, a $103.00 total, and starts as `PENDING`. The cancellation changes it to `CANCELLED`; trying to cancel it again returns 409. The server calculates the fee, total, and initial status itself, ignoring any client-supplied values for those fields.

## Run the tests

After `npm ci`, run:

```powershell
npm test
```

Tests use Node's built-in test runner and Supertest. `npm test` covers fees and HTTP responses using controlled database results, so it does not need a running database. Coverage includes invalid amounts and IDs, ownership rejection, malformed JSON, missing records, status filters, cancellation conflicts, and database failures.

To test the real SQL and persistence, start PostgreSQL and run:

```powershell
npm run test:integration
```

This suite creates a uniquely named temporary database using the configured PostgreSQL connection, loads `schema.sql` and `seed.sql`, and removes that database in its cleanup step. The database user needs permission to create databases; the local Docker setup provides this. Development records are not changed. Integration checks include exact fees and totals, rejected transfers leaving no records, ordering, filters, and two simultaneous cancellation requests.

## Continuous integration

`.github/workflows/ci.yml` runs on every push and pull request. It sets up Node.js 24, runs `npm ci` and the unit/request tests, then builds and starts the same Docker Compose services used locally. After both services are healthy, it runs the PostgreSQL integration suite. It shows service logs on failure and removes the CI containers and volumes afterward. CI credentials belong only to that disposable stack; no GitHub secrets or real credentials are required.

After pushing, open the repository's Actions tab to see the workflow result. A successful local test run does not replace checking that GitHub's run passes.

## Fee calculation

`server.js` contains the Express setup, database pool, routes, and fee functions. It exports the application and pool for tests, along with these two CommonJS functions:

- `amountToCents(amount)` validates the amount and converts it to integer cents.
- `calculateFee(amount)` calculates 3% in cents, rounds half cents up, applies the 200-cent minimum, and returns the fee in USD.

The conversion reads the decimal digits rather than multiplying a decimal amount by 100. Calculations then use small integer values until the final conversion back to USD. For example, $67.50 becomes 6750 cents; 3% is 202.5 cents, rounded to 203 cents, so the fee is $2.03. This matches the rounding rule in the PostgreSQL constraint.

The original function used 30% instead of 3%, compared the minimum fee instead of assigning it, and rounded to whole dollars. This version fixes those three problems and validates its input.

## Next steps

Before submission, finish the presentation walkthrough and review the assumptions. With more time, I would add authentication and authorization, idempotency for retried creation requests, and pagination for customer history.
