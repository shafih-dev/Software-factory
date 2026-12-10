---
name: ui-ux
description: Stack-neutral UI/UX and accessibility rules for factory runs. Use when designing or implementing user-facing screens, forms, components or flows in an existing repo, including loading/empty/error states and accessibility basics.
user-invocable: false
---

# UI/UX and accessibility

In factory runs, visual quality and AI-slop prevention come from Impeccable; see `factory:frontend-design` for how it is used. The rules below are the factory's baseline for states and accessibility.

## Follow the repo first
Reuse the existing design system, component library, layout, spacing, typography, icons, copy tone and i18n mechanism. Find the closest existing screen and imitate it. Never introduce a new UI library or styling approach. If the repo already does it differently from anything below, follow the repo.

## Every view must define
- Loading state (no layout jump if the repo avoids it)
- Empty state (with a helpful message or next action)
- Success state
- Each error case from the interface spec, with user-understandable text (reuse existing message patterns/keys)
- Disabled/permission states where relevant
- Double-submit protection for actions that write data

## Forms
- Labels tied to inputs; required fields indicated the way the repo already does
- Client validation mirrors server validation rules from the interface spec; server errors still displayed
- Preserve user input on error
- Clear focus management after submit/error (focus first invalid field or the error summary)

## Accessibility checklist
- [ ] Semantic elements (buttons are buttons, links navigate, headings in order)
- [ ] Every interactive element reachable and usable by keyboard; visible focus
- [ ] Images/icons have text alternatives or are marked decorative
- [ ] Colour is not the only carrier of meaning; contrast matches existing UI
- [ ] Dynamic messages (errors, toasts) announced to assistive tech the way the repo does it
- [ ] Stable, meaningful hooks for tests (accessible names/roles first; test ids only if the repo uses them)

## Copy
- Short, specific, consistent with existing wording. Put strings through the repo's i18n system if one exists.

## Do not
- Restyle or reorganise screens beyond the ACs
- Add animations, new breakpoints or theme changes not asked for
