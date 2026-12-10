'use strict';
// Starts/stops the repo's local services using the commands in .factory/project.md.
// Services are every key `dev_server` or `dev_server_<name>`; their readiness URL is
// `app_url` / `app_url_<name>`. Process info lives in .factory/run/app.json so any agent,
// the verify script and the SessionEnd hook can find and stop what was started.

const fs = require('fs');
const path = require('path');
const http = require('http');
const https = require('https');
const { spawn, spawnSync } = require('child_process');
const C = require('./core');

const appFile = (root) => path.join(C.runDir(root), 'app.json');

function services(cmds) {
  const out = [];
  for (const key of Object.keys(cmds || {})) {
    const m = /^dev_server(?:_([a-z0-9]+))?$/i.exec(key);
    if (!m || !C.isConfigured(cmds[key])) continue;
    const name = m[1] || 'app';
    const urlKey = m[1] ? `app_url_${m[1]}` : 'app_url';
    out.push({ name, command: cmds[key], url: C.isConfigured(cmds[urlKey]) ? cmds[urlKey] : '' });
  }
  // backend-ish services first so a frontend can reach its API on start
  const rank = (n) => (/back|api|server/i.test(n) ? 0 : /front|web|ui|client/i.test(n) ? 2 : 1);
  return out.sort((a, b) => rank(a.name) - rank(b.name));
}

function alive(pid) {
  if (!pid) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch (e) {
    return e.code === 'EPERM';
  }
}

function probe(url) {
  return new Promise((resolve) => {
    let lib;
    try {
      lib = new URL(url).protocol === 'https:' ? https : http;
    } catch {
      resolve(false);
      return;
    }
    const req = lib.get(url, { rejectUnauthorized: false }, (r) => {
      r.resume();
      resolve(r.statusCode < 500);
    });
    req.on('error', () => resolve(false));
    req.setTimeout(3000, () => {
      req.destroy();
      resolve(false);
    });
  });
}

function killTree(pid) {
  if (!alive(pid)) return;
  try {
    if (process.platform === 'win32') spawnSync('taskkill', ['/pid', String(pid), '/T', '/F'], { stdio: 'ignore', timeout: 10000 });
    else process.kill(-pid, 'SIGTERM');
  } catch {
    try {
      process.kill(pid, 'SIGKILL');
    } catch {
      /* gone */
    }
  }
}

async function status(root) {
  const rec = C.readJson(appFile(root), { services: [] });
  const out = [];
  for (const s of rec.services) {
    out.push({ ...s, alive: alive(s.pid), ready: s.url ? await probe(s.url) : alive(s.pid) });
  }
  return out;
}

async function start(root, opts = {}) {
  const cmds = C.parseCommands(root);
  if (cmds === null) return { ok: false, error: '.factory/project.md not found' };
  const list = services(cmds).filter((s) => !opts.only || s.name === opts.only);
  if (!list.length) return { ok: false, error: 'no dev_server command configured in project.md (NOT CONFIGURED)' };
  const sh = C.shellFor(cmds.shell);
  const waitSec = Number(opts.waitSec || cmds.server_wait_sec) || 180;
  const logDir = path.join(C.factoryDir(root), 'reports', 'app_logs');
  fs.mkdirSync(logDir, { recursive: true });
  const rec = C.readJson(appFile(root), { services: [] });
  const results = [];

  for (const svc of list) {
    const existing = rec.services.find((s) => s.name === svc.name && alive(s.pid));
    if (existing) {
      const ready = svc.url ? await probe(svc.url) : true;
      results.push({ name: svc.name, pid: existing.pid, url: svc.url, ready, reused: true, log: existing.log });
      continue;
    }
    if (svc.url && (await probe(svc.url))) {
      results.push({ name: svc.name, url: svc.url, ready: true, reused: true, note: 'something already answers at this URL (not started by the factory)' });
      continue;
    }
    const logPath = path.join(logDir, `${svc.name}.log`);
    const fd = fs.openSync(logPath, 'w');
    const child = spawn(sh.file, sh.args(svc.command), {
      cwd: root,
      detached: true,
      windowsHide: true,
      windowsVerbatimArguments: Boolean(sh.verbatim),
      stdio: ['ignore', fd, fd],
      env: { ...process.env, FORCE_COLOR: '0', BROWSER: 'none', CI: process.env.CI || '' },
    });
    child.unref();
    fs.closeSync(fd);
    rec.services = rec.services.filter((s) => s.name !== svc.name);
    rec.services.push({ name: svc.name, pid: child.pid, url: svc.url, command: svc.command, log: logPath, started_at: new Date().toISOString() });
    C.writeJson(appFile(root), rec);

    const startedAt = Date.now();
    const deadline = startedAt + waitSec * 1000;
    let ready = false;
    while (Date.now() < deadline) {
      if (!alive(child.pid)) break;
      // With a URL: ready when it answers. Without one: ready if still alive after 8s.
      if (svc.url ? await probe(svc.url) : Date.now() - startedAt > 8000) {
        ready = true;
        break;
      }
      await new Promise((r) => setTimeout(r, 1500));
    }
    const tail = fs.existsSync(logPath) ? fs.readFileSync(logPath, 'utf8').split(/\r?\n/).slice(-25).join('\n') : '';
    results.push({ name: svc.name, pid: child.pid, url: svc.url, ready, exited: !alive(child.pid), log: logPath, ...(ready ? {} : { log_tail: tail }) });
  }
  return { ok: results.every((r) => r.ready), services: results };
}

function stop(root) {
  const rec = C.readJson(appFile(root), { services: [] });
  const stopped = [];
  for (const s of rec.services) {
    if (alive(s.pid)) {
      killTree(s.pid);
      stopped.push(s.name);
    }
  }
  C.writeJson(appFile(root), { services: [] });
  let browser = false;
  try {
    browser = require('./browser').close(root).closed;
  } catch {
    /* browser cleanup is best effort */
  }
  return { ok: true, stopped, browser_closed: browser };
}

module.exports = { services, start, stop, status, probe, appFile };
