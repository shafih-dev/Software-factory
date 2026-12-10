---
name: api-contracts
description: Stack-neutral API and interface design rules for factory runs. Use when designing, implementing or reviewing an interface between components of an existing repo (HTTP/RPC endpoints, GraphQL operations, events, CLI commands, module boundaries) and when checking that frontend and backend designs agree field-for-field.
user-invocable: false
---

# API / interface design and contracts

## Follow the repo first
Match existing interface style: URL/path or operation naming, casing of fields, pagination, error format, auth mechanism, versioning. Find 2-3 existing endpoints/operations and imitate them. If the repo already does it differently from anything below, follow the repo.

For general REST / GraphQL / gRPC conventions (resource naming, status codes, pagination, filtering, versioning, OpenAPI) when the repo has no established pattern for something, read [references/api-design.md](references/api-design.md). Its examples are in TypeScript/NestJS and similar; they illustrate the idea only: implement with the repo's own framework and style.

## Contract stability: existing contracts stay the same
Clients (the client's frontend, mobile apps, partners, other services) depend on the interfaces that already exist. Unless the plan explicitly lists a breaking change AND the user approved it as a RISK item, every EXISTING operation is frozen:

| Frozen (must not change) | Allowed (additive) |
| --- | --- |
| address: path, method, operation/query/mutation name, topic, CLI command | new operations/endpoints |
| existing input fields: name, type, format, required-ness, accepted values, defaults | new OPTIONAL input fields with a default that keeps old behaviour |
| existing output fields: name, type, format (ids, dates, money, enums), nesting, nullability | new output fields (clients ignore unknown fields) |
| status codes / error codes and the error shape for existing cases | new error cases only for new inputs or new operations |
| pagination, sorting and filtering semantics; auth requirement; side effects | performance or internal refactors that keep all of the left column identical |

Never: rename or remove a field, narrow a type, make an optional input required, change an enum value, change a date/number format, change a status code, or change what an operation does for existing callers. If the request seems to need it, add a new field/operation (or a new version, following the repo's versioning scheme) and keep the old one working, and say so in the design.

### Within a run, the Interface spec is the contract
- After plan review passes, `## Interface spec` in `design/backend_implementation.md` is binding for BUILD: the code implements it exactly; the frontend copies field names from it.
- Any deviation found during BUILD is written in the backend report under "Deviations" with the reason, and the frontend dev is told via the orchestrator. Silent drift is a blocking review finding.

### How the reviewer verifies it
1. Machine-readable contracts in the repo (OpenAPI/Swagger files, GraphQL schema, `.proto`, JSON schemas, generated client types): diff them against the base branch (`git diff <base>...HEAD -- <file>`). Any removal, rename or type change of an existing item is blocking unless approved as RISK.
2. No such file: compare the changed route/handler/resolver/DTO/serializer code against the base branch for the frozen items above.
3. Existing contract/snapshot/API tests must still pass unchanged; editing an existing contract test to make it pass is a breaking change.

## Interface spec format (used in design/backend_implementation.md, section "## Interface spec")
For each operation:
```
### <OPERATION NAME>  (ACs: AC-1, AC-3)
- Kind / address: <e.g. HTTP method + path, RPC name, event topic, CLI command>
- Auth: <who may call; how identified>
- Input:
  | field | type | required | validation | notes |
- Output (success): <status/shape>
  | field | type | always present? | notes |
- Errors:
  | condition | status/code | error shape/message key | AC |
- Side effects: <writes, events, emails>
- Idempotency / ordering: <if relevant>
```
Field names in the spec are final. The frontend copies them exactly.

## Design rules
- Additive changes only to existing interfaces (see "Contract stability" above).
- Validate all input at the boundary; reject with the repo's standard error shape.
- Distinguish client errors (bad input, not found, forbidden) from server errors.
- Do not leak internals (stack traces, SQL, secrets) in responses.
- Authorization checked on the server for every operation that touches user data.
- Lists: define ordering and limits if they can grow.

## Contract consistency check (reviewer)
For each operation compare backend spec vs frontend design:
- [ ] same address/name and method
- [ ] every field the frontend reads exists in output with the same name/type/optionality
- [ ] every field the frontend sends exists in input with the same validation expectations
- [ ] every error case in the spec has a UI state in the frontend design
- [ ] plan/contract.md interactions and error cases are all represented
- [ ] existing operations touched by the diff keep every frozen item (see "Contract stability")
Any mismatch is a blocking finding owned by whichever side diverges from contract.md.
