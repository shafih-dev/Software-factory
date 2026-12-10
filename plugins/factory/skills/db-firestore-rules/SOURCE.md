# Source

- Original: https://github.com/firebase/agent-skills/tree/main/skills/firestore-rules-creation
- Original skill name: `firestore-rules-creation`
- Copyright: Google LLC
- License: Apache-2.0 (full text in [LICENSE](LICENSE))
- Vendored at commit `c95b90106b8264b009bc7011eb5a407bd99c8d77` on 2026-12-11

## Changes made for the software factory
- Skill renamed to `db-firestore-rules` (invoked as `factory:db-firestore-rules`).
- Added the "Factory note" at the top of SKILL.md: no real Firebase projects (no deploy/provisioning; enforced by the factory guard), local emulator or static audit for validation, repo conventions win, no subagent delegation or web fetching.
- Rules validation step changed from `firebase deploy --dry-run` to the local emulator / static audit.
- SKILL.md line endings normalised to LF. All other content is unchanged.
