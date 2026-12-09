# Wiremit Transfer Service

A small transfer service for the Wiremit Graduate Trainee practical. Customers can create transfers to their saved recipients, view their transfers, and cancel transfers that are still pending.

## Current progress

This first commit records the scope and implementation plan. The application, database, tests, and Docker setup have not been implemented yet. Startup and test instructions will be added when those steps are working.

## Planned stack

- Node.js and Express, using CommonJS modules.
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
- Rounding and reporting assumptions will be documented alongside the implementation.

## Next steps

The next implementation step is the PostgreSQL schema, sample data, and reporting queries. Remaining work is listed above; this repository is not runnable yet.
