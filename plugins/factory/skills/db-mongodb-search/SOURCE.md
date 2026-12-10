# Source

- Original: https://github.com/mongodb/agent-skills/tree/main/plugins/mongodb/skills/mongodb-search-and-ai
- Original skill name: `mongodb-search-and-ai`
- Copyright: MongoDB, Inc.
- License: Apache-2.0 (full text in [LICENSE](LICENSE))
- Vendored at commit: `967cbea1a51e6b9387304e1e88ebf57151207c70` on 2026-12-11

## Changes made for the software factory
- Skill renamed to `db-mongodb-search` (invoked as `factory:db-mongodb-search`).
- Added the "Factory note" block at the top of SKILL.md (repo conventions win; no real databases; no MCP/cloud steps; RISK rule).
- Removed the guided sample-data tour (`references/quick-start.md`) and its Atlas quickstart script (`scripts/quickstart_complete.py`), which connect to a live cluster; workflow step 0 rewritten for factory runs.
- Removed repository-maintenance files (changelog, contributor templates) where present.
- All other content is unchanged.
