#!/usr/bin/env node
'use strict';
// PreToolUse guard. Silent no-op unless the call belongs to an active factory run (the owning
// session or a factory:* agent). During a run it enforces:
//   - role separation for file writes (orchestrator/planner/reviewer: .factory only; qa: tests only)
//   - the same separation for shell commands that write files (redirects, sed -i, cp/mv/rm ...)
//   - no secret files (read, write, search, or named in shell commands); no env dumps
//   - git safety: no force-push, no push/commit on the default branch, no history rewriting;
//     specialists never commit/push/switch; commits are scanned for secrets and build junk
//   - no obviously destructive commands
// Fails open (exit 0, no output) on internal errors so it can never break normal sessions.

const os = require('os');
const path = require('path');
const C = require('../lib/core');
const { isSecretPath, scanDiff } = require('../lib/secrets');

const READ_ONLY = new Set(['orchestrator', 'planner', 'reviewer']);
const SPECIALISTS = new Set(C.ROLES);
const JUNK = /(^|\/)(node_modules|test-results|playwright-report|blob-report|\.nyc_output|coverage|cypress\/videos|cypress\/screenshots|__pycache__|\.pytest_cache|\.factory|\.impeccable)(\/|$)|\.(log|tmp)$|(^|\/)\.DS_Store$/i;

function deny(reason) {
  C.emit({
    hookSpecificOutput: { hookEventName: 'PreToolUse', permissionDecision: 'deny', permissionDecisionReason: `[factory guard] ${reason}` },
  });
  process.exit(0);
}

const shellTokens = (cmd) => cmd.split(/[\s'"`;|&<>()=,]+/).filter(Boolean);

function rel(root, p) {
  let r = path.relative(root, path.resolve(root, p)).replace(/\\/g, '/');
  if (process.platform === 'win32') r = r.toLowerCase();
  return r;
}
const inside = (r, prefix) => r === prefix || r.startsWith(`${prefix}/`);
const outsideRepo = (r) => r.startsWith('..') || path.isAbsolute(r);

// Places outside the repo the orchestrator may write (Claude Code's own memory/scratch, temp).
function allowedOutside(p) {
  const abs = path.resolve(p);
  return [os.tmpdir(), path.join(os.homedir(), '.claude')].some((d) => C.isInside(abs, d));
}

function looksLikeTestPath(r, cmds) {
  const extra = ['e2e_dir', 'unit_test_dir', 'test_dir']
    .map((k) => cmds && cmds[k])
    .filter((v) => C.isConfigured(v))
    .map((v) => v.replace(/\\/g, '/').replace(/^\.\//, '').replace(/\/+$/, '').toLowerCase());
  if (extra.some((d) => inside(r, d))) return true;
  const segs = r.split('/');
  const file = segs[segs.length - 1];
  if (segs.slice(0, -1).some((s) => /^(tests?|specs?|__tests__|__mocks__|e2e|integration|acceptance|features|cypress|playwright|testing|fixtures|testdata)$/i.test(s))) return true;
  if (/^(playwright|cypress|wdio|e2e|nightwatch|codecept|testcafe|vitest|jest)[.-][a-z.-]*$/i.test(file)) return true;
  return /(^test_|_test\.|\.test\.|\.spec\.|_spec\.|tests?\.[a-z]+$|\.feature$|^conftest\.py$)/i.test(file);
}

function checkWrite(run, role, filePath) {
  if (!filePath) return;
  if (isSecretPath(filePath)) deny(`Writing secret/credential files is forbidden (${filePath}). List the need under NEEDS-HUMAN-INPUT instead.`);
  const r = rel(run.root, filePath);
  if (outsideRepo(r)) {
    if (role === 'orchestrator' && allowedOutside(filePath)) return;
    deny(`Writing outside the repository is forbidden during a factory run (${filePath}).`);
  }
  if (inside(r, '.git')) deny('Writing inside .git is forbidden.');
  const isFactory = inside(r, '.factory');
  if (role === 'orchestrator' && !isFactory) deny(`The orchestrator never writes application code or tests. Route this change to the owning dev agent (${r}).`);
  if (READ_ONLY.has(role) && !isFactory) deny(`${role} may only write under .factory/ (${r}).`);
  if (role === 'qa-tester' && !isFactory && !looksLikeTestPath(r, C.parseCommands(run.root))) {
    deny(`qa-tester may only add or edit test files, never app code or config (${r}). Report a defect for the owning dev instead.`);
  }
  if (SPECIALISTS.has(role) && (r === '.factory/state.md' || inside(r, '.factory/run'))) deny('Only the orchestrator and the factory scripts update .factory/state.md and .factory/run/.');
}

const currentBranch = (root) => C.git(root, ['rev-parse', '--abbrev-ref', 'HEAD']);

function checkGit(run, role, cmd) {
  const def = run.state.fields.default_branch;
  for (const seg of cmd.split(/&&|\|\||;|\n|\|/)) {
    const m = /(?:^|\s)git(?:\s+-C\s+\S+|\s+-c\s+\S+)*\s+([a-z-]+)(.*)$/i.exec(seg.trim());
    if (!m) continue;
    const sub = m[1].toLowerCase();
    const toks = shellTokens(m[2] || '');

    if (role !== 'orchestrator') {
      if (['commit', 'push', 'rebase', 'merge', 'reset', 'switch', 'checkout', 'tag', 'stash', 'cherry-pick', 'revert', 'am', 'pull', 'worktree'].includes(sub)) {
        deny(`${role} must not run "git ${sub}". The orchestrator owns branches and commits.`);
      }
      if (sub === 'branch' && toks.some((t) => /^-[dDmMcCf]|^--(delete|move|copy|force)/.test(t))) deny(`${role} must not modify branches.`);
    }
    const unstageOnly = role === 'orchestrator' && ((sub === 'restore' && toks.includes('--staged') && !toks.includes('--worktree') && !toks.includes('-W')) || (sub === 'rm' && toks.includes('--cached')));
    if (READ_ONLY.has(role) && ['rm', 'mv', 'restore', 'apply', 'clean', 'init'].includes(sub) && !unstageOnly) deny(`${role} must not run "git ${sub}".`);
    if (['planner', 'reviewer'].includes(role) && sub === 'add') deny(`${role} is read-only and must not stage files.`);

    if (sub === 'push') {
      if (toks.some((t) => /^(-f|--force|--force-with-lease.*|--force-if-includes|--mirror|--delete|-d|--prune|--all|--tags)$/.test(t) || /^\+/.test(t))) {
        deny('Force, mirror, delete, --all and --tags pushes are forbidden. Push only the run branch.');
      }
      const refs = toks.filter((t) => !t.startsWith('-'));
      const targets = refs.slice(1).map((t) => t.split(':').pop().replace(/^refs\/heads\//, ''));
      if (def && targets.includes(def)) deny(`Pushing to the default branch (${def}) is forbidden.`);
      if (def && currentBranch(run.root) === def && (targets.length === 0 || targets.includes('HEAD'))) deny(`You are on the default branch (${def}); pushing it is forbidden.`);
    }
    if (sub === 'commit') {
      if (def && currentBranch(run.root) === def) deny(`Committing on the default branch (${def}) is forbidden; switch to ${run.state.fields.branch}.`);
      if (toks.includes('--amend')) deny('Amending commits is forbidden during a run; make a new commit.');
      const all = toks.includes('-a') || toks.includes('--all') || toks.some((t) => /^-[a-z]*a[a-z]*$/.test(t) && !t.startsWith('--'));
      const staged = (C.git(run.root, ['diff', '--cached', '--name-only']) || '').split('\n').filter(Boolean);
      const files = all ? [...new Set([...staged, ...(C.git(run.root, ['diff', '--name-only']) || '').split('\n').filter(Boolean)])] : staged;
      const secretFiles = files.filter(isSecretPath);
      if (secretFiles.length) deny(`Secret files would be committed (${secretFiles.join(', ')}). Unstage them (git restore --staged <file>); never commit credentials.`);
      const junk = files.filter((f) => JUNK.test(f));
      if (junk.length) deny(`Build/test output would be committed (${junk.slice(0, 8).join(', ')}${junk.length > 8 ? ', ...' : ''}). Unstage it with git restore --staged <path>.`);
      const diff = C.git(run.root, all ? ['diff', 'HEAD', '--no-color', '-U0'] : ['diff', '--cached', '--no-color', '-U0']) || '';
      const hits = scanDiff(diff);
      if (hits.length) deny(`Possible secrets in the staged changes: ${hits.slice(0, 5).map((h) => `${h.file} (${h.kind})`).join(', ')}. Remove them and use environment variables / NEEDS-HUMAN-INPUT.`);
    }
    if (sub === 'reset' && toks.includes('--hard')) deny('"git reset --hard" is forbidden during a factory run.');
    if (sub === 'clean' && toks.some((t) => /^-[a-z]*[xX]/.test(t))) deny('"git clean -x" would delete ignored files including .factory/.');
    if (sub === 'checkout' && toks.includes('--') && role !== 'orchestrator') deny('Discarding changes with git checkout -- is reserved for the orchestrator.');
    if (['filter-branch', 'filter-repo', 'replace'].includes(sub)) deny('History rewriting is forbidden.');
  }
}

const WRITE_CMD = /(^|[;&|(]\s*|\bxargs\s+)(rm|mv|cp|touch|mkdir|rmdir|del|erase|ren|rename|chmod|chown|truncate|tee|dd|install|ln|unzip|tar|patch|Remove-Item|Move-Item|Copy-Item|Rename-Item|Set-Content|Add-Content|Out-File|New-Item|Clear-Content)\b/i;

function checkShell(run, role, cmd) {
  const secret = shellTokens(cmd).find(isSecretPath);
  if (secret) deny(`Commands touching secret/credential files are forbidden (${secret}). List missing values under NEEDS-HUMAN-INPUT.`);
  if (/(^|[;&|]\s*)(printenv|env|export -p|set)\s*($|[;&|>])|\bGet-ChildItem\s+env:|\b(gci|ls|dir)\s+env:|\[Environment\]::GetEnvironmentVariables/im.test(cmd)) {
    deny('Dumping environment variables is forbidden (may print secrets).');
  }
  if (/\brm\s+(-[a-z]*r[a-z]*f|-[a-z]*f[a-z]*r|-r\s+-f|-f\s+-r)[a-z]*\s+(\/|~|\.|\*|\.\.|\$HOME|[A-Za-z]:[\\/]?)(\/?\s|\/?$)/i.test(cmd)) {
    deny('Recursive delete of a root, home or repo directory is forbidden.');
  }
  if (/\bRemove-Item\b[^\n]*-Recurse[^\n]*\s(\/|~|\.|\*|\.\.|[A-Za-z]:\\?)(\s|$)/i.test(cmd)) deny('Recursive delete of a root, home or repo directory is forbidden.');
  if (/\bdrop\s+(database|schema)\b/i.test(cmd) || /\btruncate\s+table\b/i.test(cmd) || /\bflushall\b/i.test(cmd)) {
    deny('Destructive database commands are forbidden. Destructive steps are RISK items that need human approval.');
  }
  if (/\b(curl|wget|Invoke-WebRequest|iwr)\b[^\n]*\|\s*(ba|z)?sh\b/i.test(cmd)) deny('Piping downloaded scripts into a shell is forbidden.');
  // Firebase CLI: only the local Emulator Suite and help/version. Everything else talks to a real
  // Firebase/Google Cloud project (deploy, provisioning, auth import, data writes) and is a human step.
  for (const m of cmd.matchAll(/(?:^|[;&|(\n])\s*(?:npx(?:\.cmd)?\s+(?:-y\s+|--yes\s+)?)?firebase(?:-tools(?:@\S+)?)?(?:\.cmd)?\s+(\S+)/gi)) {
    const sub = m[1].toLowerCase();
    if (!/^(emulators:(start|exec|export)|--version|-v|help|--help|-h)$/.test(sub)) {
      deny(`"firebase ${sub}" talks to a real Firebase project and is forbidden during a factory run. Validate with the emulator (firebase emulators:exec ...) and list deploy/provisioning steps under NEEDS-HUMAN-INPUT.`);
    }
  }

  checkGit(run, role, cmd);

  if (READ_ONLY.has(role)) {
    if (/\bsed\s+(-[a-z]*i|--in-place)|\bperl\s+-[a-z]*i/i.test(cmd)) deny(`${role} may not edit files in place.`);
    // allow writes that only target .factory/ (e.g. saving test output, the run log)
    const stripped = cmd
      .replace(/\b(tee|mkdir|touch|Out-File|Set-Content|Add-Content|New-Item)\b((\s+-[-\w]+)*\s+["']?[^\s"']*\.factory[\\/][^\s"']*["']?)+/gi, '')
      .replace(/\S*\.factory[\\/]\S*/g, '');
    if (WRITE_CMD.test(stripped)) deny(`${role} may not change files with shell commands (only under .factory/). ${role === 'orchestrator' ? 'Route code changes to a dev agent.' : ''}`);
    const redirects = [...cmd.matchAll(/(?<![0-9&<>=-])>{1,2}\|?\s*([^\s&|;)]+)/g)].map((m) => m[1]);
    const bad = redirects.find((t) => !/^(\/dev\/null|nul|\$null|&\d)$/i.test(t) && !/(^|[\\/])\.factory[\\/]/.test(t.replace(/^["']/, '')));
    if (bad) deny(`${role} may redirect output only into .factory/ (got ${bad}).`);
  }
}

function main() {
  const input = C.readHookInput();
  const run = C.resolveRun({ cwd: input.cwd, sessionId: input.session_id, agentType: input.agent_type });
  if (!run || !C.runAppliesTo(run, input)) return;
  if (run.state.fields.status === 'awaiting-human' && !C.isFactoryAgent(input.agent_type)) {
    // While paused the human is talking to the session; keep only the hard safety rules.
    run.paused = true;
  }

  const role = C.roleOf(input.agent_type) || 'orchestrator';
  const tool = input.tool_name || '';
  const ti = input.tool_input || {};

  if (tool === 'Edit' || tool === 'Write' || tool === 'MultiEdit' || tool === 'NotebookEdit') {
    const p = ti.file_path || ti.notebook_path || '';
    if (run.paused) {
      if (isSecretPath(p)) deny(`Writing secret/credential files is forbidden (${p}).`);
      return;
    }
    checkWrite(run, role, p);
  } else if (tool === 'Read') {
    if (isSecretPath(ti.file_path)) deny(`Reading secret/credential files is forbidden (${ti.file_path}). Only names of required variables may be recorded, never values.`);
  } else if (tool === 'Grep' || tool === 'Glob') {
    if (isSecretPath(ti.path) || (tool === 'Glob' && isSecretPath(ti.pattern)) || (tool === 'Grep' && isSecretPath(ti.glob))) {
      deny('Searching secret/credential files is forbidden.');
    }
  } else if (tool === 'Bash' || tool === 'PowerShell') {
    const cmd = String(ti.command || '');
    if (run.paused) {
      const secret = shellTokens(cmd).find(isSecretPath);
      if (secret) deny(`Commands touching secret/credential files are forbidden (${secret}).`);
      return;
    }
    checkShell(run, role, cmd);
  }
}

try {
  main();
} catch (e) {
  process.stderr.write(`factory guard: ${e.message}\n`);
}
process.exit(0);
