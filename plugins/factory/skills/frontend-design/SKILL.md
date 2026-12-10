---
name: frontend-design
description: How the factory uses Impeccable (the design skill, its playbooks and its deterministic anti-pattern detector) to build and review UI without AI slop in an existing client repo. Use in factory runs when designing, building, reviewing or QA-testing user-facing screens, components, styles or copy.
user-invocable: false
---

# Frontend design with Impeccable (factory runs)

Impeccable (by Paul Bakaus, Apache-2.0) is installed with the factory as a dependency. It gives you:
- the **`impeccable:impeccable` skill**: design principles, the *craft floor* (rules read before every UI edit) and one playbook per design move (`reference/<command>.md`);
- a **deterministic detector** (62 rules: AI tells such as gradient text, glow shadows, nested cards, overused fonts, plus quality problems such as low contrast, tiny text, overflow, skipped headings), which the factory runs through `<factory CLI> design ...`. Source scans read CSS, class names (e.g. Tailwind) and HTML; styles written as inline JS objects (`style={{...}}`) are only seen by the rendered-page scan (`design scan-url`), so prefer the repo's styling approach over inline style objects.

Load the `impeccable:impeccable` skill with the Skill tool when you start UI work (if it is not already in your context). Read its SKILL.md principles, then only the playbooks named below. Ignore its menu and routing: in a factory run you never present menus or ask the user questions.

## Factory rules that override Impeccable defaults
1. **Refinement, not redesign.** A client repo already has a visual identity. Default mode is *refinement*: keep the existing brand, tokens, components, layout language and copy; new UI must look like it always belonged there. Redesign only when the request explicitly asks for one.
2. **The brief wins.** The request, `plan/frontend.md` and the repo's design system beat Impeccable's taste. Steer playbooks that change character (`bolder`, `quieter`, `colorize`, `delight`, `overdrive`, `animate` beyond state feedback) are used ONLY when the request asks for that move.
3. **No interviews.** Never run `init`, `document`'s question rounds, `shape`'s interview, `live` or `generate`. Our agents have no question tool; Impeccable's own fallback applies: infer from the explicit brief (`.factory/request.md`, `.factory/issue.md`, README, existing UI) and LABEL every inferred fact.
4. **No repo pollution.** `PRODUCT.md`, `DESIGN.md` and `.impeccable/` that the run creates are git-excluded by the factory and never committed (unless the repo already tracks them). Never add Impeccable ignores to the repo's config; waivers go in `.factory/design/design_waivers.md`.
5. **Scope.** Fix design problems only in what the change touches. Pre-existing design debt elsewhere is reported (open items), not fixed.

## Design context (Phase 4, DESIGN mode)
- `PRODUCT.md` / `DESIGN.md` at the repo root exist: read them; do not modify them.
- Missing `PRODUCT.md`: write it at the repo root using the schema in Impeccable's `reference/init.md` (Step 4), filled only from the brief and the repo, every inferred line marked `(inferred: <source>)`. It stays local.
- Missing `DESIGN.md` and the change adds or restyles UI: follow only the extraction steps of `reference/document.md` (tokens, type scale, colours, radii, spacing, components taken from the existing code); skip its question steps and write `not captured (factory run)` for qualitative sections. This lets the detector flag drift from the client's design system.
- Pick the surface mode from Impeccable's SKILL.md (Persuade / Operate / Read / Experience) and write it in your design together with "refinement" or "new surface".
- Read `reference/shape.md` for planning the UX of new surfaces, minus the interview.
- **Wiring snapshot:** before any UI file is edited, record the links/forms/handlers of the existing UI files you plan to change: `<factory CLI> design before <file> <file> ...`. The build must keep them (checked automatically). The engine inventories static `.html`/`.htm` only; component files (JSX/TSX/Vue/Svelte...) are skipped with a note, so protect their behaviour with tests instead.
- In `design/frontend_implementation.md` add `## Design direction`: mode, refinement/new, design-system sources, which playbooks the build will apply.

## Build (Phase 7, BUILD and FIX modes)
- Read Impeccable's `reference/craft-floor.md` before the first UI edit (contrast, spacing, type, states, motion, copy, the "refuse" list).
- Apply the playbooks the change needs, as checklists, never as licence to restyle:
  - always for new or changed screens: `harden` (error, empty, loading, overflow, long text, i18n) and `adapt` (screen sizes);
  - user-facing text: `clarify`;
  - last step: `polish`;
  - only if the request asks: `typeset`, `layout`, `onboard`, `optimize`, or a steer playbook.
- Look at the result in the running app with the factory browser (`<factory CLI> app start`, then `browser batch "open <url>" "screenshot .factory/reports/screenshots/<view>.png" ...` at desktop and `set viewport 390 844`).
- Then run **`<factory CLI> design check`** until `Verdict: PASS`. It scans the UI files you changed, compares with the base branch and fails on NEW findings (pre-existing ones are ignored) and on wiring removed since the snapshot. Writes `.factory/reports/design_report.md`.
  - Real problem: fix it.
  - Confident false positive or a requirement of the brief/brand: add a row to `.factory/design/design_waivers.md` (`| rule id | file | reason |`, reason names the evidence, e.g. "client brand guide p.4 requires the neon CTA"). The reviewer audits every waiver.
  - `Verdict: NOT RUN` (engine unavailable): not a pass; say so in your report.
- Your report lists the playbooks applied, the design-check verdict and any waivers.

## Review (Phase 8, reviewer)
- Re-run `<factory CLI> design check`; a FAIL is a blocking finding for frontend-dev. Audit each waiver: weak reason = blocking.
- For each touched screen/component, apply Impeccable's `reference/critique.md` (heuristic UX score, ranked issues; use `critique-rubric.md`) and `reference/audit.md` (accessibility, performance, theming, responsive; P0 to P3). P0/P1 in changed UI = blocking; P2/P3 = non-blocking. Never request a redesign of untouched UI.

## QA (Phase 9)
- For each page the change touches, with the app running: `<factory CLI> design scan-url <url>` and `<factory CLI> design scan-url <url> --viewport 390x844`. Rendered checks (contrast, tiny text, overflow, broken images) only run here. A new error-severity finding on a changed element is a defect for frontend-dev.

## Impeccable's own hooks
Impeccable's plugin may print design-hook findings after edits and at the end of a turn. Inside a factory run: frontend-dev treats per-edit findings like detector output (fix or waive). The orchestrator never acts on them itself; the design gate decides.
