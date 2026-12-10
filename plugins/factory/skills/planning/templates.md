# Plan file templates

Copy the skeleton, fill it in, delete sections that do not apply. Keep every heading that does apply.

## plan/backend.md (same shape for plan/frontend.md)
```markdown
# Backend plan
Request type: feature-change | bug-fix | refactor/other

## Goal
<1-3 sentences: what changes for the user/system and why>

## Design intent (frontend.md only)
- Change type: refinement of existing UI | new surface (redesign only if the request says so)
- Surface mode: Persuade (marketing) | Operate (app/task) | Read (docs/content) | Experience (showcase)
- Brand/design constraints from the request or repo:

## Affected areas (locate, do not prescribe)
- <existing module/area> - <what about it changes>

## Acceptance criteria
- AC-1: Given ..., When ..., Then ...
- AC-2: ...

## Constraints
- Follow existing conventions in <area>; no new dependencies unless unavoidable (then say why)

## Assumptions
## Not in scope
```

## plan/contract.md
```markdown
# Frontend/backend contract (behaviour, not code)

## Interactions
| # | Interaction | Caller | Data sent (fields, meaning, required?) | Data returned | ACs |
| - | ----------- | ------ | -------------------------------------- | ------------- | --- |

## Error cases
| Case | When | What the caller must observe | ACs |

## Existing interfaces touched (frozen unless a RISK item says otherwise)
| Interface (operation/endpoint/event) | Used by | Change allowed |
| --- | --- | --- |
| e.g. GET /api/users/:id | web app, mobile | additive only (new optional field) |

## Invariants
- <e.g. "an email is unique per account">
```

## plan/code_review.md
```markdown
# Review checklist for this change
- [ ] CR-1 (AC-1): <what the reviewer must confirm in the code/tests>
- [ ] CR-2: tests exist for each AC and fail without the change (bug-fix: regression test)
- [ ] CR-3: no changes outside affected areas; no unrelated formatting/renames
- [ ] CR-4: input validation and error handling for <inputs>
- [ ] CR-5: no secrets, no debug leftovers, follows lint/style rules
- [ ] CR-n: <change-specific security/data checks>
```

## plan/qa_test.md
```markdown
# QA scenarios
| ID | AC | Type (browser/API-call/CLI-run) | Preconditions | Steps | Expected |
| -- | -- | ------------------------------- | ------------- | ----- | -------- |
| QA-1 | AC-1 | browser | ... | 1. ... 2. ... | ... |

## Data/setup needed
## Not testable locally (and why)
```

## plan/manifest.md
```markdown
# Stage manifest
Request type: <type>

## Stages
- backend: REQUIRED - <reason>
- frontend: SKIP - <reason>
- contract: SKIP - <reason>
- qa: REQUIRED - <reason>

## Risks
- RISK: <destructive or irreversible step> - <affected data/system> - <mitigation>
(or "None")

## Open questions (BLOCKING)
(or "None")

## AC index
| AC | Summary | Owner stage |
```
