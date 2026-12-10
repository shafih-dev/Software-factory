---
name: e2e-testing
description: Stack-neutral end-to-end and behavioural testing strategy for factory runs (browser, API-call and CLI-run variants). Use when exercising a locally running app from the outside to verify acceptance criteria, writing e2e test files, capturing screenshots/evidence, or reporting QA defects.
user-invocable: false
---

# End-to-end / behavioural testing

Two deliverables per scenario: (1) EVIDENCE that the AC holds in the running app, (2) an AUTOMATED test committed to the repo so the behaviour stays verified.

## Follow the repo first
If the repo has an e2e framework, use it: its config, folder, patterns (page objects, fixtures, selectors) and the configured `e2e` command. If the repo already does it differently from anything below, follow the repo.

## Running the app
- Use the factory app runner, never ad-hoc background processes: `<factory CLI> app start` (starts every `dev_server*` from project.md in the background, waits until each `app_url*` answers, logs to `.factory/reports/app_logs/`), `app status`, `app stop`. The CLI path is in your injected run context.
- If start fails, read the log tail in its output. Missing env/service = BLOCKED with that reason; a crash caused by the change = defect for the owning dev.
- If the e2e tool starts the server itself (`e2e_needs_server: no`), do not start it twice.
- Always `app stop` when you finish.

## Tools for evidence
- **Browser (any stack):** `<factory CLI> browser <command>` drives a headless Chrome (agent-browser: open, snapshot -i, click/fill by ref or selector, wait, get/is, eval, screenshot, console, errors, network). Run each browser scenario as ONE `batch` call, save screenshots straight to `.factory/reports/screenshots/<QA-id>-<state>.png`, and check `errors`/`console`. Full guide: [browser.md](browser.md).
- **API-call:** the repo's HTTP client in tests, or `curl` against the local URL for evidence (request + status + body excerpt).
- **CLI-run:** run the entry command; capture stdout/stderr and exit code.

## General procedure
1. Map each scenario in `plan/qa_test.md` to one automated test (name includes the scenario/AC id where the style allows).
2. Prepare state through supported means only: seed scripts, fixtures, public APIs, UI flows. Never write directly into shared databases.
3. Start the app (above). Collect evidence per scenario.
4. Write the automated tests in the repo's e2e location and style, then run them (configured `e2e` command, or the repo's test runner for the file you added). On failure re-run once to rule out flakiness; report flaky behaviour as such.
5. Report per scenario PASS / FAIL / BLOCKED with evidence. Defects need repro steps, expected, actual, owner.

## When the repo has no e2e setup
- API/CLI scenarios: write black-box tests with the repo's EXISTING unit-test runner (calling the local API or the CLI), in its test folder. No new dependency.
- Browser scenarios: verify with the factory browser (`<factory CLI> browser`, evidence + screenshots). Do NOT add a browser test framework on your own: adding one is a new dependency and a deviation. Record "browser e2e framework not present; verified via factory browser; suggested follow-up" in the report. Add one only if `plan/qa_test.md` or the request explicitly asks for it.

## Variant guides
- Browser flows: [browser.md](browser.md)
- API calls: [api.md](api.md)
- CLI runs: [cli.md](cli.md)

## Do not
- Fix application code, or change app config to make tests pass
- Use production/staging URLs, real payment/email/SMS providers, or real credentials
- Leave servers, browsers or background processes running
- Weaken assertions or delete existing tests to hide a defect
