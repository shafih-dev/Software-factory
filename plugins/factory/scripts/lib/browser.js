'use strict';
// Browser automation for QA/frontend agents via agent-browser (vercel-labs/agent-browser,
// Apache-2.0): a native CLI that keeps a headless Chrome open in a background daemon and
// drives it over CDP, one short shell command per step (or many steps with `batch`).
//
// `factory browser <agent-browser args>` adds what a factory run needs:
//   - a pinned version, installed privately under ~/.claude/factory-data/tools on first use
//     (no global npm install, no MCP server started in every Claude Code session)
//   - one isolated browser session per run (--session factory-<run_id>)
//   - screenshot/pdf/record paths resolved against the repo root, parent folders created
//   - cleanup: `factory app stop` and the SessionEnd hook close the run's browser session

const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');
const C = require('./core');

const VERSION = process.env.FACTORY_AGENT_BROWSER_VERSION || '0.45.0';
const isWin = process.platform === 'win32';
const toolsDir = () => path.join(C.dataDir(), 'tools', `agent-browser-${VERSION}`);

function nativeBinaryIn(prefix) {
  const scope = path.join(prefix, 'node_modules', '@agent-browser');
  if (!fs.existsSync(scope)) return null;
  for (const pkg of fs.readdirSync(scope)) {
    const bin = path.join(scope, pkg, 'bin');
    if (!fs.existsSync(bin)) continue;
    const exe = fs.readdirSync(bin).find((f) => /^agent-browser(\.exe)?$/.test(f));
    if (exe) return path.join(bin, exe);
  }
  return null;
}

// Resolution: FACTORY_AGENT_BROWSER (explicit path) > private pinned install > agent-browser on PATH.
function resolve() {
  if (process.env.FACTORY_AGENT_BROWSER && fs.existsSync(process.env.FACTORY_AGENT_BROWSER)) {
    return { file: process.env.FACTORY_AGENT_BROWSER, source: 'FACTORY_AGENT_BROWSER' };
  }
  const priv = nativeBinaryIn(toolsDir());
  if (priv) return { file: priv, source: `private install ${VERSION}` };
  const onPath = C.which('agent-browser');
  if (onPath) return { file: onPath, source: 'PATH', shell: isWin && /\.(cmd|bat)$/i.test(onPath) };
  return null;
}

// One-time private install of the pinned version (about 20 s, needs npm and network).
function install() {
  fs.mkdirSync(toolsDir(), { recursive: true });
  const r = spawnSync(isWin ? 'npm.cmd' : 'npm', ['install', '--prefix', toolsDir(), '--no-audit', '--no-fund', '--loglevel=error', `agent-browser@${VERSION}`], {
    encoding: 'utf8',
    shell: isWin,
    timeout: 600000,
    windowsHide: true,
  });
  const bin = nativeBinaryIn(toolsDir());
  return bin ? { ok: true, file: bin } : { ok: false, error: String(r.stderr || r.error || 'npm install failed').trim().slice(-600) };
}

function ensure() {
  const found = resolve();
  if (found) return { ok: true, ...found };
  const inst = install();
  return inst.ok ? { ok: true, file: inst.file, source: `private install ${VERSION} (just installed)` } : inst;
}

const PATH_CMDS = new Set(['screenshot', 'pdf']);

// Make a path argument absolute (relative = repo root) and create its folder.
function fixPath(root, p) {
  if (!p || p.startsWith('-')) return p;
  const abs = path.isAbsolute(p) ? p : path.resolve(root, p);
  fs.mkdirSync(path.dirname(abs), { recursive: true });
  // forward slashes: agent-browser's batch parser treats backslashes as escapes; Windows accepts '/'
  return abs.replace(/\\/g, '/');
}

// Rewrite one command (array of tokens) so file outputs land where the agent expects.
function fixCommand(root, toks) {
  const [cmd, ...rest] = toks;
  if (PATH_CMDS.has(cmd)) {
    const i = rest.findIndex((t) => !t.startsWith('-') && /[\\/.]/.test(t));
    if (i > -1) rest[i] = fixPath(root, rest[i]);
  }
  if (cmd === 'record' && rest[0] === 'start' && rest[1]) rest[1] = fixPath(root, rest[1]);
  return [cmd, ...rest];
}

// Split a batch item string like `fill #name "Ann Lee"` into tokens (simple quote handling).
function splitItem(s) {
  const out = [];
  const re = /"((?:[^"\\]|\\.)*)"|'([^']*)'|(\S+)/g;
  let m;
  while ((m = re.exec(s))) out.push(m[1] !== undefined ? m[1].replace(/\\"/g, '"') : m[2] !== undefined ? m[2] : m[3]);
  return out;
}
const joinItem = (toks) => toks.map((t) => (/[\s"]/.test(t) ? `"${t.replace(/"/g, '\\"')}"` : t)).join(' ');

function sessionName(root) {
  const st = C.readState(root);
  return `factory-${(st && st.fields.run_id) || 'adhoc'}`;
}

function buildArgs(root, args) {
  let a = [...args];
  if (a[0] === 'batch') {
    a = ['batch', ...a.slice(1).map((item) => (item.startsWith('-') ? item : joinItem(fixCommand(root, splitItem(item)))))];
  } else if (a.length) {
    a = fixCommand(root, a);
  }
  if (!args.includes('--session')) a = ['--session', sessionName(root), ...a];
  return a;
}

// Run agent-browser with inherited stdio; returns the exit code.
function run(root, args) {
  const bin = ensure();
  if (!bin.ok) {
    process.stderr.write(`factory browser: agent-browser is not available and could not be installed: ${bin.error}\nRun "factory doctor", or mark browser scenarios BLOCKED.\n`);
    return 2;
  }
  const r = spawnSync(bin.file, buildArgs(root, args), {
    cwd: root,
    stdio: 'inherit',
    shell: Boolean(bin.shell),
    windowsHide: true,
    env: { ...process.env, NO_COLOR: '1' },
  });
  return r.status === null ? 1 : r.status;
}

// Close this run's browser session (used by `app stop`, abort and the SessionEnd hook).
function close(root) {
  const bin = resolve();
  if (!bin) return { ok: true, closed: false };
  const r = spawnSync(bin.file, ['--session', sessionName(root), 'close'], { cwd: root, encoding: 'utf8', timeout: 10000, shell: Boolean(bin.shell), windowsHide: true });
  return { ok: true, closed: r.status === 0 };
}

module.exports = { VERSION, resolve, ensure, install, run, close, buildArgs, splitItem, sessionName };
