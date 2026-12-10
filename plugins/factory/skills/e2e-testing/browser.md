# Browser scenarios (factory browser = agent-browser)

The factory drives a headless Chrome through **agent-browser** (a native CLI; the browser stays open between commands in a background daemon). Always call it through the factory CLI, which pins the version, isolates the run's browser session and fixes file paths:

```
<factory CLI> browser <agent-browser command ...>
```

`<factory CLI>` is `node "<plugin>/scripts/factory.js"` (the exact path is in your injected run context). Below, `B` stands for `<factory CLI> browser`.

## Core loop
1. `B open http://localhost:<port>/path` - launch (first call) and navigate.
2. `B snapshot -i` - interactive elements with refs:
   ```
   - textbox "Name" [ref=e2]
   - button "Greet" [ref=e3]
   ```
3. Act with refs or CSS selectors: `B fill @e2 "Ann"`, `B click @e3`, `B click "button[type=submit]"`, `B press Enter`, `B select "#country" "NL"`, `B check "#terms"`.
4. Wait for the outcome, never sleep blindly: `B wait --text "Welcome"`, `B wait --url "**/dashboard"`, `B wait "#spinner" --state hidden`, `B wait --load networkidle` (may never settle with websockets/polling; prefer text/selector waits).
5. Observe and assert: `B get text "#result"`, `B get url`, `B get value "#email"`, `B is visible "#error"`, `B is enabled "button"`, `B get count ".row"`, or `B eval "<js expression>"` for anything else (e.g. computed colour).
6. Evidence: `B screenshot .factory/reports/screenshots/<QA-id>-<state>.png` (relative paths resolve to the repo root; folders are created). `--full` for a full page.

Refs (`@e2`) are valid only for the snapshot they came from: after navigation or a DOM change, run `snapshot -i` again (or use a CSS selector / visible text).

## Do a whole scenario in ONE call
`batch` runs steps in order and prints each result. Use it for every scenario: fewer round trips, fewer tokens.

```
B batch "open http://localhost:4317/" "fill #name \"Ann Lee\"" "click button[type=submit]" "wait --text \"Hello Ann Lee\"" "get text #result" "screenshot .factory/reports/screenshots/QA-1-success.png"
```

Add `--bail` right after `batch` to stop at the first failing step. Quote arguments that contain spaces with `\"...\"` inside the item.

## Checks every browser scenario should include
- The AC's observable outcome (text, navigation, enabled/disabled, error message).
- `B errors` (uncaught page errors) and `B console` (console messages): an error caused by the change is a defect.
- For data flows, `B network requests --type xhr,fetch` shows the calls the page made (method, URL, status), handy to prove the UI used the right endpoint.
- Error states from the plan (invalid input, empty input, server error only if the repo has a supported way to trigger it).
- Mobile/other viewport only if an AC mentions it: `B set viewport 390 844`.

## Selecting elements
- Prefer what users perceive: refs from `snapshot -i` (role + accessible name), labels, visible text (`B find text "Sign in" click` / `B find label "Email" fill "a@b.c"`).
- CSS selectors are fine for stable ids/test ids the repo already uses. Do not add test ids to app code yourself; report a defect if one is truly needed.
- A click fails loudly if the target is hidden, disabled or covered (the error names the cover, e.g. a cookie banner): handle the banner like a user would, or report it.

## Cleanup and troubleshooting
- `<factory CLI> app stop` also closes the run's browser. If you only used the browser: `B close`.
- "agent-browser is not available": the factory installs it on first use; if that fails, run `<factory CLI> doctor` and report browser scenarios BLOCKED with its message.
- A warning that Chrome is behind the stable release is harmless for local QA.
- Turn a scenario you verified with the browser into an automated test in the repo's own e2e framework when one exists (see SKILL.md). The browser run is evidence; the committed test keeps the behaviour verified.
