# Where to look and how to read it

Technology-neutral. Use whatever of these exists; ignore the rest.

## CI / pipelines (highest trust)
- Workflow/pipeline files in common CI locations (hidden CI folders at repo root, pipeline YAML at root, CI config folders).
- Read the job steps in order: setup (language version), install, lint, type-check, build, test, e2e.
- Note services the job starts (databases, caches, browsers). These hint at what local e2e needs.
- Note env vars the job sets. Non-secret values may be reused for local runs; secret references go to NEEDS-HUMAN-INPUT.

## Scripts and task runners
- Script sections inside manifests, make-style files, task files, `scripts/` or `bin/` folders, container compose files.
- Script names reveal intent (dev, start, serve, test, test:unit, e2e, lint, format, check, typecheck, build). Copy the invocation through the runner the repo uses.

## Docs
- README "Getting started", "Development", "Testing" sections; CONTRIBUTING; docs/ folder.
- Docs can be stale: if docs and CI disagree, CI wins. Mention the conflict in project.md.

## Manifests and lockfiles
- The manifest identifies the language and frameworks (dependency names).
- The lockfile identifies the package manager. Exactly one lockfile type should exist; if several exist, note it and prefer the one CI uses.
- Language/runtime version pins (version files, engine fields, toolchain files) go into project.md.

## Tool configs
- Lint/format configs: record that they exist and that agents must satisfy them.
- Test runner configs: test file location and naming pattern, coverage thresholds.
- E2E configs: base URL, whether the e2e tool starts the server itself (then `e2e_needs_server: no`) or expects it running (`e2e_needs_server: yes`).
- Type-check configs: whether type-checking is a separate command.

## App entrypoint and URL
- Dev-server script plus port from config, env template, or framework default stated in docs.
- For APIs: base path and a health or simple GET route for readiness checks.
- For CLIs/libraries: the entry command or module; app_url is `NOT CONFIGURED`.

## Conventions (sample real files)
- Layout: where routes/handlers, services, models, UI components, tests live.
- Naming: file case style, test file suffix/prefix, component naming.
- Patterns: error handling style, validation approach, data access layer, state management, styling approach, i18n.
- Test style: framework, assertion style, fixtures/factories, how mocks are done.

## Red flags to report
- No tests at all (say so; dev agents will add tests in the closest idiomatic style).
- Tests already failing on the base branch: the baseline run right after discovery records them as pre-existing.
- Generated code folders (do not hand-edit).
- Vendored dependencies (do not edit).
