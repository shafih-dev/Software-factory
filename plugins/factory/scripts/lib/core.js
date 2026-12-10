'use strict';
// Shared helpers for every factory script and hook: repo/run resolution, state.md,
// session registry, project.md commands, logging, small process helpers.
// No dependencies beyond Node's standard library.

const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');

const ACTIVE_STATUSES = new Set(['running', 'awaiting-human', 'finishing']);
const NOT_CONFIGURED = 'NOT CONFIGURED';
const PLUGIN_NAME = 'factory';
const ROLES = ['planner', 'backend-dev', 'frontend-dev', 'reviewer', 'qa-tester'];

// ---------- agent identity ----------
// Plugin agents arrive in hook input as "factory:<name>". Accept the legacy "factory-<name>" too.
function roleOf(agentType) {
  const a = String(agentType || '');
  const m = /^factory[:-](.+)$/.exec(a);
  return m && ROLES.includes(m[1]) ? m[1] : '';
}
const isFactoryAgent = (agentType) => roleOf(agentType) !== '';

// ---------- filesystem / git ----------
function findRepoRoot(startDir) {
  let dir = path.resolve(startDir || process.cwd());
  for (;;) {
    if (fs.existsSync(path.join(dir, '.git'))) return dir;
    const parent = path.dirname(dir);
    if (parent === dir) return null;
    dir = parent;
  }
}

function git(root, args, opts = {}) {
  try {
    return execFileSync('git', args, {
      cwd: root,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
      timeout: opts.timeout || 60000,
      maxBuffer: 64 * 1024 * 1024,
    }).trim();
  } catch {
    return null;
  }
}

function which(cmd) {
  try {
    const out = execFileSync(process.platform === 'win32' ? 'where' : 'which', [cmd], {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    });
    return out.split(/\r?\n/)[0].trim() || null;
  } catch {
    return null;
  }
}

const samePath = (a, b) => {
  const n = (p) => path.resolve(p).replace(/\\/g, '/').replace(/\/+$/, '');
  return process.platform === 'win32' ? n(a).toLowerCase() === n(b).toLowerCase() : n(a) === n(b);
};
const isInside = (child, parent) => {
  const r = path.relative(path.resolve(parent), path.resolve(child));
  return r === '' || (!r.startsWith('..') && !path.isAbsolute(r));
};

// ---------- .factory paths ----------
const factoryDir = (root) => path.join(root, '.factory');
const stateFile = (root) => path.join(factoryDir(root), 'state.md');
const runDir = (root) => path.join(factoryDir(root), 'run');

// ---------- state.md (flat key: value frontmatter + markdown body) ----------
function parseState(text) {
  const m = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/.exec(text);
  if (!m) return { fields: {}, order: [], body: text };
  const fields = {};
  const order = [];
  for (const line of m[1].split(/\r?\n/)) {
    const kv = /^([A-Za-z0-9_]+):\s?(.*)$/.exec(line);
    if (!kv) continue;
    fields[kv[1]] = kv[2].trim();
    order.push(kv[1]);
  }
  return { fields, order, body: m[2] };
}

function serializeState(st) {
  const keys = [...st.order];
  for (const k of Object.keys(st.fields)) if (!keys.includes(k)) keys.push(k);
  const clean = (v) => String(v ?? '').replace(/[\r\n]+/g, ' ');
  return `---\n${keys.map((k) => `${k}: ${clean(st.fields[k])}`).join('\n')}\n---\n${st.body || ''}`;
}

function readState(root) {
  const f = stateFile(root);
  if (!fs.existsSync(f)) return null;
  return parseState(fs.readFileSync(f, 'utf8'));
}

function writeState(root, st) {
  st.fields.updated_at = new Date().toISOString();
  const f = stateFile(root);
  const tmp = `${f}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, serializeState(st));
  fs.renameSync(tmp, f);
}

// ---------- session registry ----------
// Maps Claude Code session ids to the repo a run lives in, so hooks and the CLI find the run
// even when the session was started in a workspace folder and the repo was cloned below it.
function dataDir() {
  return process.env.FACTORY_DATA_DIR || path.join(os.homedir(), '.claude', 'factory-data');
}
const registryDir = () => path.join(dataDir(), 'sessions');

function registerSession(sessionId, root) {
  if (!sessionId) return;
  fs.mkdirSync(registryDir(), { recursive: true });
  const f = path.join(registryDir(), `${sessionId.replace(/[^A-Za-z0-9_-]/g, '_')}.json`);
  fs.writeFileSync(f, JSON.stringify({ session_id: sessionId, root, registered_at: new Date().toISOString() }, null, 2));
}

function registryEntries() {
  const dir = registryDir();
  if (!fs.existsSync(dir)) return [];
  const out = [];
  for (const name of fs.readdirSync(dir)) {
    if (!name.endsWith('.json')) continue;
    try {
      out.push(JSON.parse(fs.readFileSync(path.join(dir, name), 'utf8')));
    } catch {
      /* ignore corrupt entries */
    }
  }
  return out;
}

function lookupSession(sessionId) {
  if (!sessionId) return null;
  const f = path.join(registryDir(), `${sessionId.replace(/[^A-Za-z0-9_-]/g, '_')}.json`);
  try {
    return JSON.parse(fs.readFileSync(f, 'utf8')).root || null;
  } catch {
    return null;
  }
}

function activeRunAt(root) {
  if (!root || !fs.existsSync(root)) return null;
  const st = readState(root);
  if (!st || !ACTIVE_STATUSES.has(st.fields.status)) return null;
  return { root, state: st };
}

// Distinct active runs known to the registry.
function activeRegisteredRuns() {
  const seen = new Map();
  for (const e of registryEntries()) {
    if (!e.root) continue;
    const key = path.resolve(e.root).toLowerCase();
    if (seen.has(key)) continue;
    const run = activeRunAt(e.root);
    if (run) seen.set(key, run);
  }
  return [...seen.values()];
}

// Resolve the active run a hook call belongs to.
//   1. the session is registered to a repo with an active run
//   2. the cwd is inside a repo with an active run
//   3. exactly one registered active run lives inside the cwd (workspace folder case)
//   4. the call comes from a factory agent and exactly one registered active run exists
function resolveRun({ cwd, sessionId, agentType } = {}) {
  const bySession = activeRunAt(lookupSession(sessionId));
  if (bySession) return bySession;
  const here = activeRunAt(findRepoRoot(cwd || process.cwd()));
  if (here) return here;
  const runs = activeRegisteredRuns();
  const below = runs.filter((r) => cwd && isInside(r.root, cwd));
  if (below.length === 1) return below[0];
  if (isFactoryAgent(agentType) && runs.length === 1) return runs[0];
  return null;
}

// A run applies to a hook call when it is the owning session or one of the factory's agents.
function runAppliesTo(run, input) {
  if (!run) return false;
  if (isFactoryAgent(input.agent_type)) return true;
  return Boolean(input.session_id) && run.state.fields.session_id === input.session_id;
}

// Repo root for CLI commands run by the orchestrator through the Bash tool.
//   --root flag > FACTORY_ROOT env > repo at cwd with .factory > single active run below cwd > repo at cwd
function resolveCliRoot(explicit) {
  if (explicit) return findRepoRoot(explicit);
  if (process.env.FACTORY_ROOT) return findRepoRoot(process.env.FACTORY_ROOT);
  const cwd = process.cwd();
  const here = findRepoRoot(cwd);
  if (here && fs.existsSync(stateFile(here))) return here;
  const below = activeRegisteredRuns().filter((r) => isInside(r.root, cwd));
  if (below.length === 1) return below[0].root;
  return here;
}

// ---------- project.md commands block ----------
function parseCommands(root) {
  const f = path.join(factoryDir(root), 'project.md');
  if (!fs.existsSync(f)) return null;
  const m = /```factory-commands\r?\n([\s\S]*?)```/.exec(fs.readFileSync(f, 'utf8'));
  if (!m) return {};
  const out = {};
  for (const line of m[1].split(/\r?\n/)) {
    const kv = /^\s*([A-Za-z0-9_]+)\s*:\s*(.*)$/.exec(line);
    if (kv) out[kv[1]] = kv[2].trim();
  }
  return out;
}

function isConfigured(value) {
  if (!value) return false;
  const v = String(value).trim();
  return v !== '' && v.toUpperCase() !== NOT_CONFIGURED && !/^(none|n\/a|-)$/i.test(v);
}

// ---------- log ----------
function appendLog(root, who, inputs, outputs, result) {
  const f = path.join(factoryDir(root), 'log.md');
  if (!fs.existsSync(factoryDir(root))) return;
  if (!fs.existsSync(f)) fs.writeFileSync(f, '# Factory run log\n');
  fs.appendFileSync(
    f,
    `\n## ${new Date().toISOString()} - ${who}\n- inputs: ${inputs || '-'}\n- outputs: ${outputs || '-'}\n- result: ${result || '-'}\n`
  );
}

// ---------- small JSON file helpers (for .factory/run/*.json) ----------
function readJson(file, fallback) {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch {
    return fallback;
  }
}
function writeJson(file, value) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, `${JSON.stringify(value, null, 2)}\n`);
}

// ---------- shell selection for running repo commands ----------
function findBash() {
  if (process.platform !== 'win32') return '/bin/sh';
  const candidates = [];
  if (process.env.CLAUDE_CODE_GIT_BASH_PATH) candidates.push(process.env.CLAUDE_CODE_GIT_BASH_PATH);
  const gitExe = which('git');
  if (gitExe) {
    const gitRoot = path.resolve(path.dirname(gitExe), '..');
    candidates.push(path.join(gitRoot, 'bin', 'bash.exe'), path.join(gitRoot, 'usr', 'bin', 'bash.exe'));
  }
  candidates.push('C:\\Program Files\\Git\\bin\\bash.exe');
  return candidates.find((c) => c && fs.existsSync(c)) || null;
}

function shellFor(pref) {
  const p = String(pref || '').toLowerCase();
  const cmd = { file: process.env.ComSpec || 'cmd.exe', args: (c) => ['/d', '/s', '/c', c], verbatim: true, name: 'cmd' };
  if (p === 'powershell' || p === 'pwsh') {
    return { file: p === 'pwsh' ? 'pwsh' : 'powershell.exe', args: (c) => ['-NoProfile', '-Command', c], name: p };
  }
  if (p === 'cmd') return cmd;
  const bash = findBash();
  if (!bash) return cmd;
  return { file: bash, args: (c) => ['-c', c], name: process.platform === 'win32' ? 'bash' : 'sh' };
}

// ---------- hook I/O ----------
function readHookInput() {
  let input = {};
  try {
    input = JSON.parse(fs.readFileSync(0, 'utf8') || '{}');
  } catch {
    return {};
  }
  // Opt-in troubleshooting: FACTORY_DEBUG_HOOKS=1 logs who/what each hook saw (no tool contents).
  if (process.env.FACTORY_DEBUG_HOOKS) {
    try {
      fs.mkdirSync(dataDir(), { recursive: true });
      const ti = input.tool_input || {};
      fs.appendFileSync(
        path.join(dataDir(), 'hook-debug.log'),
        `${JSON.stringify({
          t: new Date().toISOString(),
          event: input.hook_event_name,
          session: input.session_id,
          agent_type: input.agent_type,
          agent_id: input.agent_id,
          tool: input.tool_name,
          target: ti.file_path || (ti.command ? String(ti.command).slice(0, 80) : undefined),
          cwd: input.cwd,
          source: input.source,
          bg: Array.isArray(input.background_tasks) ? input.background_tasks.length : undefined,
        })}\n`
      );
    } catch {
      /* never break a hook for logging */
    }
  }
  return input;
}

// Synchronous write to stdout: safe to follow with process.exit() even on Windows pipes.
function emit(obj) {
  fs.writeSync(1, typeof obj === 'string' ? obj : JSON.stringify(obj));
}

module.exports = {
  emit,
  ACTIVE_STATUSES,
  NOT_CONFIGURED,
  PLUGIN_NAME,
  ROLES,
  roleOf,
  isFactoryAgent,
  findRepoRoot,
  git,
  which,
  samePath,
  isInside,
  factoryDir,
  stateFile,
  runDir,
  parseState,
  serializeState,
  readState,
  writeState,
  dataDir,
  registerSession,
  registryEntries,
  lookupSession,
  activeRunAt,
  activeRegisteredRuns,
  resolveRun,
  runAppliesTo,
  resolveCliRoot,
  parseCommands,
  isConfigured,
  appendLog,
  readJson,
  writeJson,
  shellFor,
  readHookInput,
};
