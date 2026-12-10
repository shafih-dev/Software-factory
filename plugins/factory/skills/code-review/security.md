# Security basics checklist

- [ ] **Secrets**: no keys, tokens, passwords, connection strings or real personal data in code, tests, fixtures, logs or committed config. Env var names only.
- [ ] **Input validation**: all external input (request bodies, params, headers, files, CLI args, messages) validated at the boundary.
- [ ] **Injection**: queries, shell commands, templates, file paths and regexes built with the repo's safe APIs (parameterised queries, argument arrays, escaping helpers), never string concatenation of untrusted input.
- [ ] **Output encoding**: user-controlled data rendered through the framework's escaping; no raw HTML insertion of untrusted data.
- [ ] **AuthN/AuthZ**: every new or changed operation enforces who may call it, server-side, using the repo's existing mechanism; object-level access checked (user can only touch their own records).
- [ ] **Sensitive data exposure**: responses, logs and errors do not leak secrets, tokens, internal IDs that matter, stack traces or other users' data.
- [ ] **File handling**: uploads/paths restricted (type, size, location); no path traversal.
- [ ] **CSRF/CORS/session**: changes keep the repo's existing protections intact.
- [ ] **Dependencies**: no new dependency without need; no unpinned or suspicious packages.
- [ ] **Unsafe operations**: no disabled TLS verification, no eval of untrusted input, no overly broad permissions.
- [ ] **Destructive operations**: deletes/migrations guarded and flagged RISK.
