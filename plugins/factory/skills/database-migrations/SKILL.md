---
name: database-migrations
description: Stack-neutral database design and safe-migration rules for factory runs. Use when a change to an existing repo adds or alters persistent data - tables/collections, columns/fields, indexes, constraints, data backfills - or when a design must decide how schema changes are rolled out.
user-invocable: false
---

# Database design and safe migrations

## First, follow the repo
Use the repo's existing migration tool, folder, naming and ordering scheme. Find 2-3 recent migrations and imitate them. Never hand-edit an already-applied migration; add a new one. If the repo already handles schema changes differently (e.g. schema files, ORM sync), follow the repo.

## Engine-specific best practices (load before designing or writing data changes)
`project.md` names the database engine(s) under "Database". Before you design a schema change, a migration, a new query pattern or an index, load the matching skill with the Skill tool and read the references relevant to the change (not all of them):

| Engine (in project.md) | Skill | Read first for schema work |
| --- | --- | --- |
| PostgreSQL (incl. Supabase, Neon, RDS/Aurora Postgres, CockroachDB-compatible) | `factory:db-postgres` | `references/schema-*.md`, `query-missing-indexes.md`, `schema-foreign-key-indexes.md`, `lock-short-transactions.md`; `security-rls-*.md` if the repo uses RLS |
| MySQL / MariaDB (incl. PlanetScale, Aurora MySQL) | `factory:db-mysql` | `references/primary-keys.md`, `data-types.md`, `composite-indexes.md`, `online-ddl.md` |
| MongoDB (incl. Atlas, DocumentDB-compatible) | `factory:db-mongodb-schema` | embed vs reference, schema validation, the anti-patterns; then `factory:db-mongodb-queries` for indexes, `factory:db-mongodb-connection` if client setup changes, `factory:db-mongodb-search` only for Atlas Search / Vector Search features |
| SQLite, SQL Server, Oracle, other SQL | no engine skill: use the general rules here plus the closest SQL skill (`factory:db-postgres` or `factory:db-mysql`) for indexing and query principles, adapted to the engine's dialect | |
| Firestore (Firebase) | `factory:db-firestore` (data model, indexes, SDK usage); `factory:db-firestore-rules` whenever `firestore.rules` changes; reviewer audits with `factory:db-firebase-rules-audit` | the edition (Standard/Enterprise) from repo config, the data-model and indexes reference; every new collection/field needs matching security rules |
| DynamoDB, Redis, others | no engine skill yet: general rules here; follow the repo's existing data-access code closely | |

Precedence: the repo's existing schema, ORM/ODM, migration tool and conventions win over the engine skill; the engine skill wins over personal habit. Its SQL/shell examples illustrate a rule; express the change through the repo's migration tool or ORM. Record in your design which engine rules you applied (e.g. "FK index per db-postgres schema-foreign-key-indexes").

## Design rules
- Model the minimum the ACs need. Reuse existing entities before adding new ones.
- Name things in the repo's existing style (case, plurality, prefixes).
- Every new field: type, nullability, default, and who writes it. Every new relation: ownership and delete behaviour.
- Add constraints the business rules imply (uniqueness, not-null, foreign keys) if the repo uses constraints elsewhere.
- Add an index only for a query the change actually introduces.

## Safe migration checklist
- [ ] Additive first: add new nullable/defaulted fields before making them required.
- [ ] Backward compatible: old code keeps working while the migration is applied (expand, then contract later).
- [ ] Reversible: a down/rollback path exists if the repo's tool supports it, or the report states why not.
- [ ] Large data backfills are separate from schema changes and can be re-run safely (idempotent).
- [ ] No data loss without RISK: dropping/renaming fields or tables, type narrowing, deleting rows, rewriting values.
- [ ] Locking/size noted for big tables (if the repo documents such concerns).
- [ ] Seed/fixture/test data updated so tests reflect the new schema.

## RISK handling
Any destructive or irreversible step must be listed as `RISK` in the design and in the dev report. Dev agents write the migration code but NEVER run destructive migrations against any non-test database. The orchestrator stops and asks before proceeding past a RISK item.

## Testing
- Run migrations only against the repo's local/test database setup described in `project.md`.
- Unit/integration tests cover new constraints (e.g. duplicate rejected) and the migration's effect where the repo tests migrations.
- If no local database is available, mark it NEEDS-HUMAN-INPUT; do not point at shared or production databases.
