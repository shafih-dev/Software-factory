---
name: backend-security
description: Stack-neutral backend security, authentication and authorization rules for factory runs. Use when designing, implementing or reviewing server-side changes in an existing repo that touch login/sessions/tokens, roles and permissions, user data access, input handling, secrets, rate limiting, security headers or anything exposed to the network.
user-invocable: false
---

# Backend security, authentication and authorization

## Rule zero: the repo's mechanism, extended, never replaced
Every repo already has an auth mechanism (session cookie, JWT, API key, OAuth provider, framework guard/middleware/decorator) and a validation style. Find where it is applied today and apply the SAME mechanism to new or changed operations. Do not introduce a second auth library, a new token format, a new password hashing scheme or a new validation library unless the plan explicitly asks for it (then it is a RISK/deviation item).

The reference files show concrete examples in particular languages (TypeScript/NestJS, Python, ...). They illustrate the idea only: implement it with the repo's own stack, libraries and patterns.

## When to read which reference
| Change touches | Read |
| --- | --- |
| login, logout, sign-up, sessions, tokens (JWT/OAuth/API keys), MFA, password storage/reset, roles/permissions | [references/authentication.md](references/authentication.md) |
| input validation, injection, output encoding, secrets, rate limiting, security headers, CORS, dependency risk, OWASP Top 10 checks | [references/security.md](references/security.md) |
| the repo uses **Firebase Authentication** | the `factory:firebase-auth` skill (sign-in providers, ID tokens, auth in security rules); Firestore/Storage rules: `factory:db-firestore-rules`, reviewed with `factory:db-firebase-rules-audit` |

Read only the sections relevant to the change.

## Non-negotiables for every backend change
1. **Authorization on the server, per operation and per object.** Every new or changed operation states who may call it (Interface spec "Auth" line) and enforces it server-side with the repo's mechanism. Object-level checks: a user can only read/change records they own or are permitted to (no IDOR). Missing check = blocking finding.
2. **Validate at the boundary.** All external input (body, params, query, headers, files, messages) is validated with the repo's validation approach: type, length, format, allowed values. Reject with the repo's standard error shape and status.
3. **No injection.** Parameterised queries / the ORM's safe API; argument arrays for processes; never build SQL, shell commands, file paths, templates or regexes by concatenating untrusted input.
4. **No secret in code, tests, fixtures, logs or responses.** Configuration comes from environment variables by NAME; new variables are listed under NEEDS-HUMAN-INPUT and added to the env template (`.env.example` or equivalent) without values.
5. **No information leaks.** Errors returned to clients never contain stack traces, SQL, internal paths, other users' data or whether an account exists (for login/reset flows, use the repo's generic message).
6. **Passwords and tokens.** Use the repo's existing hashing and token utilities. If none exist and the plan requires one: a slow, salted password hash (Argon2id/bcrypt/scrypt), constant-time comparison, short-lived tokens, refresh/revocation as the repo's model allows; never store plaintext or reversible passwords.
7. **Keep existing protections.** CSRF, CORS allow-lists, cookie flags (HttpOnly, Secure, SameSite), rate limits and security headers that exist must stay intact; widen them only if the plan says so (RISK).
8. **Least privilege for data access.** New queries select only needed fields; admin-only paths stay admin-only; background jobs use the narrowest credentials the repo offers.

## In the design (backend_implementation.md)
For each operation in the Interface spec: the Auth line (who, how verified), input validation rules, and the error cases for unauthenticated (401-style) vs forbidden (403-style) vs not found, matching the repo's existing behaviour (some repos return not-found instead of forbidden to avoid leaking existence; follow them).

## Tests to add
- Unauthenticated call is rejected; authenticated-but-not-permitted call is rejected; permitted call succeeds.
- Another user's object cannot be read or changed.
- Invalid input is rejected with the standard error shape; boundary values accepted.
- Regression test for any security bug being fixed.

## Review checklist additions (reviewer)
- [ ] Every new/changed operation has server-side authn + authz, including object-level checks
- [ ] Validation present for every input field in the Interface spec
- [ ] No new auth/crypto/validation library without an approved plan item
- [ ] No secrets, tokens or personal data in diff, logs, fixtures or error messages
- [ ] Existing CSRF/CORS/cookie/header/rate-limit protections unchanged
