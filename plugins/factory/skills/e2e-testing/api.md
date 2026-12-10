# API-call scenarios

- Call the running local app at `app_url` using the repo's existing HTTP/RPC test client if it has one; otherwise the simplest tool already available.
- For each operation in the interface spec that a scenario covers, check: status/code, response shape (required fields present with correct types), error format, side effects (follow-up read shows the change).
- Test every error case listed in `plan/contract.md` / the interface spec: invalid input, missing auth, forbidden, not found, conflict.
- Authentication: use test users/tokens created by the repo's seed or test helpers. Never real credentials. If none exist, mark auth scenarios BLOCKED and list it in NEEDS-HUMAN-INPUT.
- Evidence: method, address, request body (redact tokens), status, response excerpt.
- Make tests independent: create the data each test needs; clean up if the repo pattern does.
