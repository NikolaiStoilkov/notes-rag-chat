# Architecture decisions

## ADR-007: Database
We chose PostgreSQL 16 over MongoDB because most of our data is relational and we need
transactions across orders and invoices. Read replicas are used for reporting.

## ADR-009: Background jobs
Background jobs run on BullMQ backed by Redis. Jobs must be idempotent because they
can be retried up to 5 times with exponential backoff.
