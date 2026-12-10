'use strict';
// Phase 0 helpers: find or clone the target repo, fetch an issue, create the run branch,
// seed .factory/state.md and register the session.

const fs = require('fs');
const path = require('path');
const https = require('https');
const { spawnSync } = require('child_process');
const C = require('./core');

const DEFAULT_CAPS = {
  cap_plan_review: '2',
  cap_code_review: '3',
  cap_qa: '3',
  cap_verify: '2',
  cap_total_rounds: '8',
  cap_stop_attempts: '3',
};

// ---------- URLs ----------
// Accepts https://host/owner/name(.git)(/issues/N|/pull/N|/tree/...)?, git@host:owner/name.git, owner/name is NOT accepted.
function parseRepoUrl(input) {
  if (!input) return null;
  const s = String(input).trim().replace(/[)>.,;]+$/, '');
  if (/^file:\/\//i.test(s)) {
    // Local bare/plain repo (used for testing and air-gapped mirrors)
    const name = s.replace(/[\\/]+$/, '').split(/[\\/]/).pop().replace(/\.git$/, '');
    return { host: 'local', owner: 'local', name, full: `local/${name}`, cloneUrl: s, issue: null, pr: null, local: true };
  }
  let host;
  let rest;
  let m = /^git@([^:]+):(.+)$/.exec(s);
  if (m) {
    host = m[1];
    rest = m[2];
  } else {
    try {
      const u = new URL(s);
      if (!/^(https?|ssh|git):$/.test(u.protocol)) return null;
      host = u.hostname;
      rest = u.pathname.replace(/^\/+/, '');
    } catch {
      return null;
    }
  }
  const parts = rest.replace(/\.git$/, '').split('/').filter(Boolean);
  if (parts.length < 2) return null;
  // GitLab subgroups: everything before a "-" marker or known keyword is the project path
  let cut = parts.findIndex((p, i) => i >= 2 && /^(-|issues|pull|pulls|merge_requests|tree|blob|commit|commits|wiki|src)$/.test(p));
  if (cut === -1) cut = parts.length;
  const repoParts = parts.slice(0, cut);
  const owner = repoParts.slice(0, -1).join('/');
  const name = repoParts[repoParts.length - 1].replace(/\.git$/, '');
  const after = parts.slice(cut).filter((p) => p !== '-');
  let issue = null;
  let pr = null;
  if (/^issues$/.test(after[0]) && /^\d+$/.test(after[1] || '')) issue = Number(after[1]);
  if (/^(pull|pulls|merge_requests)$/.test(after[0]) && /^\d+$/.test(after[1] || '')) pr = Number(after[1]);
  const cloneUrl = /^git@/.test(s) ? s.replace(/\/(issues|pull|tree|blob).*$/, '') : `https://${host}/${owner}/${name}.git`;
  return { host: host.toLowerCase(), owner, name, full: `${owner}/${name}`, cloneUrl, issue, pr };
}

function remoteMatches(root, repo) {
  const remotes = C.git(root, ['remote', '-v']) || '';
  if (repo.local) return remotes.toLowerCase().includes(repo.cloneUrl.toLowerCase());
  const want = `${repo.host}[:/]+${repo.full.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(\\.git)?(\\s|$)`;
  return new RegExp(want, 'i').test(remotes);
}

// ---------- tools ----------
function toolFacts() {
  const gh = C.which('gh');
  let ghAuth = false;
  if (gh) ghAuth = spawnSync('gh', ['auth', 'status'], { stdio: 'ignore', timeout: 15000, windowsHide: true }).status === 0;
  return {
    git: Boolean(C.which('git')),
    gh: Boolean(gh),
    gh_authenticated: ghAuth,
    glab: Boolean(C.which('glab')),
    docker: Boolean(C.which('docker')),
    node: process.version,
  };
}

// ---------- locate or clone ----------
function gitRepoDirsBelow(dir) {
  try {
    return fs
      .readdirSync(dir, { withFileTypes: true })
      .filter((d) => d.isDirectory() && !d.name.startsWith('.') && fs.existsSync(path.join(dir, d.name, '.git')))
      .map((d) => path.join(dir, d.name));
  } catch {
    return [];
  }
}

function locate({ cwd, repoUrl, tools }) {
  const here = C.findRepoRoot(cwd);
  if (!repoUrl) {
    if (here) return { ok: true, root: here, how: 'current folder' };
    const below = gitRepoDirsBelow(cwd);
    if (below.length === 1) return { ok: true, root: below[0], how: 'only repo in this folder' };
    if (below.length === 0) {
      return { ok: false, stop: `No git repository in ${cwd}. Open Claude Code inside the client repo, or include the repo URL with the requirements so the factory can clone it.` };
    }
    return { ok: false, stop: `Several repositories in ${cwd}: ${below.map((d) => path.basename(d)).join(', ')}. Include the repo URL (or open Claude Code inside the right repo).` };
  }

  const repo = parseRepoUrl(repoUrl);
  if (!repo) return { ok: false, stop: `Could not parse repository URL: ${repoUrl}` };
  if (here && remoteMatches(here, repo)) return { ok: true, root: here, how: 'current folder matches URL', repo };
  for (const d of gitRepoDirsBelow(cwd)) {
    if (remoteMatches(d, repo)) return { ok: true, root: d, how: 'existing clone in this folder', repo };
  }
  if (here) {
    return {
      ok: false,
      stop: `The current folder is a different repository (${here}). Open Claude Code in a workspace folder (not inside another repo) or inside the clone of ${repo.full}.`,
    };
  }
  let target = path.join(cwd, repo.name);
  if (fs.existsSync(target)) target = path.join(cwd, `${repo.name}-${repo.owner.replace(/\//g, '-')}`);
  if (fs.existsSync(target)) return { ok: false, stop: `Cannot clone: ${target} already exists and is not a clone of ${repo.full}.` };

  const useGh = repo.host === 'github.com' && tools.gh && tools.gh_authenticated;
  const res = useGh
    ? spawnSync('gh', ['repo', 'clone', repo.full, target], { encoding: 'utf8', timeout: 900000, windowsHide: true })
    : spawnSync('git', ['clone', repo.cloneUrl, target], { encoding: 'utf8', timeout: 900000, windowsHide: true, env: { ...process.env, GIT_TERMINAL_PROMPT: '0' } });
  if (res.status !== 0) {
    return {
      ok: false,
      stop: `Cloning ${repo.full} failed: ${String(res.stderr || res.error || '').trim().slice(-600)}. For a private repo, install and log in to the GitHub CLI (gh auth login) or configure git credentials, then retry.`,
    };
  }
  return { ok: true, root: target, how: `cloned with ${useGh ? 'gh' : 'git'}`, repo };
}

// ---------- repo facts ----------
function repoFacts(root) {
  const tracked = (C.git(root, ['ls-files']) || '').split('\n').filter(Boolean);
  const head = C.git(root, ['rev-parse', '--verify', 'HEAD']);
  const current = C.git(root, ['rev-parse', '--abbrev-ref', 'HEAD']);
  const remotes = (C.git(root, ['remote']) || '').split('\n').filter(Boolean);
  let def = null;
  const originHead = C.git(root, ['symbolic-ref', '--short', 'refs/remotes/origin/HEAD']);
  if (originHead) def = originHead.replace(/^origin\//, '');
  if (!def) {
    for (const b of ['main', 'master', 'trunk', 'develop']) {
      if (C.git(root, ['rev-parse', '--verify', '--quiet', `refs/heads/${b}`])) {
        def = b;
        break;
      }
    }
  }
  const dirty = (C.git(root, ['status', '--porcelain']) || '')
    .split('\n')
    .filter((l) => l && !/\.factory\//.test(l));
  return {
    root,
    has_commits: Boolean(head),
    tracked_files: tracked.length,
    current_branch: current,
    default_branch: def || current,
    remotes,
    remote_url: remotes.length ? C.git(root, ['remote', 'get-url', remotes.includes('origin') ? 'origin' : remotes[0]]) : '',
    dirty: dirty.length > 0,
    dirty_files: dirty.slice(0, 20),
  };
}

// Bring an existing clean clone up to date with its upstream (fast-forward only).
function syncUpstream(root, facts) {
  if (!facts.remotes.length || facts.dirty) return { synced: false, note: facts.dirty ? 'dirty tree, not synced' : 'no remote' };
  C.git(root, ['fetch', '--quiet', '--prune'], { timeout: 180000 });
  const upstream = C.git(root, ['rev-parse', '--abbrev-ref', '--symbolic-full-name', '@{u}']);
  if (!upstream) return { synced: false, note: 'current branch has no upstream' };
  const behind = Number(C.git(root, ['rev-list', '--count', 'HEAD..@{u}']) || 0);
  if (!behind) return { synced: true, behind: 0, upstream };
  const ok = C.git(root, ['merge', '--ff-only', '@{u}']) !== null;
  return { synced: ok, behind, upstream, note: ok ? `fast-forwarded ${behind} commit(s)` : 'could not fast-forward (diverged); left as is' };
}

function ensureExcluded(root) {
  const gitDir = C.git(root, ['rev-parse', '--git-dir']);
  const infoDir = path.resolve(root, gitDir || '.git', 'info');
  fs.mkdirSync(infoDir, { recursive: true });
  const f = path.join(infoDir, 'exclude');
  const text = fs.existsSync(f) ? fs.readFileSync(f, 'utf8') : '';
  const add = [];
  if (!/^\/?\.factory\/?\s*$/m.test(text)) add.push('/.factory/');
  if (!/^\/?\.impeccable\/?\s*$/m.test(text)) add.push('/.impeccable/');
  // Design context files the factory may generate for Impeccable stay local unless the repo already tracks them
  for (const ctx of ['PRODUCT.md', 'DESIGN.md']) {
    const tracked = C.git(root, ['ls-files', '--error-unmatch', ctx]) !== null;
    if (!tracked && !fs.existsSync(path.join(root, ctx)) && !new RegExp(`^/?${ctx.replace('.', '\\.')}\\s*$`, 'm').test(text)) add.push(`/${ctx}`);
  }
  if (add.length) {
    fs.appendFileSync(f, `${text && !text.endsWith('\n') ? '\n' : ''}# software factory run artifacts (local only)\n${add.join('\n')}\n`);
  }
}

// ---------- issue ----------
function httpsJson(url) {
  return new Promise((resolve) => {
    const req = https.get(url, { headers: { 'User-Agent': 'factory-cli', Accept: 'application/vnd.github+json' } }, (res) => {
      let body = '';
      res.on('data', (d) => (body += d));
      res.on('end', () => {
        try {
          resolve(res.statusCode === 200 ? JSON.parse(body) : null);
        } catch {
          resolve(null);
        }
      });
    });
    req.on('error', () => resolve(null));
    req.setTimeout(15000, () => {
      req.destroy();
      resolve(null);
    });
  });
}

async function fetchIssue(root, repo, number, tools) {
  let data = null;
  let source = '';
  if (repo.host === 'github.com' && tools.gh) {
    const r = spawnSync('gh', ['issue', 'view', String(number), '-R', repo.full, '--json', 'title,body,comments,labels,url,state'], {
      encoding: 'utf8',
      timeout: 60000,
      windowsHide: true,
    });
    if (r.status === 0) {
      try {
        data = JSON.parse(r.stdout);
        source = 'gh';
      } catch {
        /* fall through */
      }
    }
  }
  if (!data && repo.host === 'github.com') {
    const issue = await httpsJson(`https://api.github.com/repos/${repo.full}/issues/${number}`);
    if (issue) {
      const comments = (await httpsJson(`https://api.github.com/repos/${repo.full}/issues/${number}/comments?per_page=50`)) || [];
      data = {
        title: issue.title,
        body: issue.body,
        url: issue.html_url,
        state: issue.state,
        labels: (issue.labels || []).map((l) => ({ name: l.name })),
        comments: comments.map((c) => ({ author: { login: c.user && c.user.login }, body: c.body })),
      };
      source = 'public API';
    }
  }
  if (!data) return { ok: false, note: `Could not fetch issue #${number} of ${repo.full} (private repo without gh, or not GitHub). Paste the issue text instead.` };
  let md = `# Issue #${number}: ${data.title}\n\n- url: ${data.url || ''}\n- state: ${data.state || ''}\n- labels: ${(data.labels || []).map((l) => l.name).join(', ') || '-'}\n- fetched via: ${source}\n\n## Body\n\n${data.body || '(empty)'}\n`;
  for (const c of data.comments || []) md += `\n## Comment by ${(c.author && c.author.login) || 'unknown'}\n\n${c.body || ''}\n`;
  const file = path.join(C.factoryDir(root), 'issue.md');
  fs.writeFileSync(file, md);
  return { ok: true, file: '.factory/issue.md', title: data.title };
}

// ---------- state ----------
function seedState(root, f) {
  const now = new Date().toISOString();
  const fields = {
    run_id: now.replace(/[-:.TZ]/g, '').slice(0, 14),
    session_id: f.session_id || '',
    status: 'running',
    phase: '0',
    mode: '',
    done_phases: '',
    request_type: '',
    slug: f.slug,
    repo_root: root,
    repo_url: f.repo_url || '',
    issue: f.issue || '',
    branch: f.branch,
    base_branch: f.base_branch,
    default_branch: f.default_branch,
    has_remote: f.has_remote,
    pr_cli: f.pr_cli,
    round_plan_review: '0',
    round_code_review: '0',
    round_qa: '0',
    round_verify: '0',
    total_rounds: '0',
    ...DEFAULT_CAPS,
    stop_attempts: '0',
    risk_approved: '',
    skip: '',
    awaiting: '',
    pr_url: '',
    started_at: now,
    updated_at: now,
  };
  const st = {
    order: Object.keys(fields),
    fields,
    body:
      '\n# Factory run state\n\nMachine-readable fields are in the frontmatter. Change them only with\n' +
      '`factory state set|done|bump` (the orchestrator) - never by hand-editing during a run.\n\n## Notes\n',
  };
  C.writeState(root, st);
}

async function initRun({ cwd, session, slug, repoUrl, issueUrl }) {
  const tools = toolFacts();
  if (!tools.git) return { exit: 1, out: { ok: false, stop: 'git is not installed or not on PATH.' } };
  const issueRepo = issueUrl ? parseRepoUrl(issueUrl) : null;
  if (issueUrl && (!issueRepo || !issueRepo.issue)) return { exit: 1, out: { ok: false, stop: `Not an issue URL: ${issueUrl}` } };
  const effectiveRepoUrl = repoUrl || (issueRepo ? issueUrl : null);

  const loc = locate({ cwd, repoUrl: effectiveRepoUrl, tools });
  if (!loc.ok) return { exit: 1, out: { ok: false, tools, stop: loc.stop } };
  const root = loc.root;
  let facts = repoFacts(root);
  if (!facts.has_commits || facts.tracked_files === 0) {
    return { exit: 1, out: { ok: false, ...facts, tools, stop: 'Repository has no commits or no tracked files. The factory only changes existing projects.' } };
  }
  const existing = C.readState(root);
  if (existing && C.ACTIVE_STATUSES.has(existing.fields.status)) {
    return {
      exit: 1,
      out: { ok: false, ...facts, tools, state: existing.fields, stop: `An unfinished factory run exists in ${root} on branch ${existing.fields.branch}. Use /factory:run resume, or /factory:run abort to discard it.` },
    };
  }
  if (facts.dirty) {
    return { exit: 1, out: { ok: false, ...facts, tools, stop: `Working tree of ${root} has uncommitted changes. Commit or stash them first so the factory branch starts clean.` } };
  }
  const sync = loc.how.startsWith('cloned') ? { synced: true, note: 'fresh clone' } : syncUpstream(root, facts);
  facts = repoFacts(root);

  const cleanSlug = String(slug || '').toLowerCase().replace(/[^a-z0-9-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40);
  if (!cleanSlug) return { exit: 2, out: { ok: false, stop: 'usage: factory init --slug <short-slug> --session <id> [--repo <url>] [--issue <url>]' } };
  let branch = `factory/${cleanSlug}`;
  if (C.git(root, ['rev-parse', '--verify', '--quiet', `refs/heads/${branch}`])) branch = `${branch}-${Date.now().toString(36).slice(-4)}`;
  const base = facts.current_branch;
  if (C.git(root, ['switch', '-c', branch]) === null) return { exit: 1, out: { ok: false, ...facts, tools, stop: `Could not create branch ${branch}.` } };

  const fdir = C.factoryDir(root);
  if (existing) {
    const archive = path.join(root, `.factory-archive-${existing.fields.run_id || Date.now()}`);
    fs.renameSync(fdir, archive);
    fs.mkdirSync(fdir);
    fs.renameSync(archive, path.join(fdir, 'previous-run'));
  }
  for (const d of ['plan', 'design', 'reports', 'reports/screenshots', 'reports/verify_logs', 'run']) fs.mkdirSync(path.join(fdir, d), { recursive: true });
  ensureExcluded(root);

  const prCli = /github\.com/i.test(facts.remote_url || '') ? (tools.gh_authenticated ? 'gh' : '') : /gitlab/i.test(facts.remote_url || '') && tools.glab ? 'glab' : '';
  seedState(root, {
    session_id: session,
    slug: cleanSlug,
    repo_url: (loc.repo && loc.repo.cloneUrl) || facts.remote_url || '',
    issue: issueUrl || '',
    branch,
    base_branch: base,
    default_branch: facts.default_branch,
    has_remote: facts.remotes.length ? 'yes' : 'no',
    pr_cli: prCli,
  });
  C.registerSession(session, root);

  let issue = null;
  if (issueRepo && issueRepo.issue) issue = await fetchIssue(root, issueRepo, issueRepo.issue, tools);
  C.appendLog(root, 'orchestrator (intake)', 'chat requirements', 'state.md, branch', `repo ${loc.how}; created ${branch} from ${base}`);
  return {
    exit: 0,
    out: { ok: true, root, how: loc.how, sync, ...facts, branch, base_branch: base, factory_dir: fdir, pr_cli: prCli || 'none', tools, issue },
  };
}

function resumeRun({ cwd, session, root: explicit }) {
  const root = explicit ? C.findRepoRoot(explicit) : C.resolveCliRoot() || C.findRepoRoot(cwd);
  if (!root) return { exit: 1, out: { ok: false, stop: 'No repository with a factory run found from this folder.' } };
  const st = C.readState(root);
  if (!st) return { exit: 1, out: { ok: false, root, stop: 'No .factory/state.md found; nothing to resume.' } };
  if (!C.ACTIVE_STATUSES.has(st.fields.status)) {
    return { exit: 1, out: { ok: false, root, state: st.fields, stop: `The last run is already ${st.fields.status}. Start a new one with /factory:run <requirements>.` } };
  }
  const facts = repoFacts(root);
  if (facts.current_branch !== st.fields.branch) {
    if (facts.dirty) return { exit: 1, out: { ok: false, ...facts, stop: `Uncommitted changes and you are on ${facts.current_branch}, not the run branch ${st.fields.branch}.` } };
    if (C.git(root, ['switch', st.fields.branch]) === null) return { exit: 1, out: { ok: false, ...facts, stop: `Could not switch to run branch ${st.fields.branch}.` } };
  }
  st.fields.session_id = session || st.fields.session_id;
  st.fields.status = 'running';
  st.fields.stop_attempts = '0';
  st.fields.awaiting = '';
  C.writeState(root, st);
  C.registerSession(session, root);
  ensureExcluded(root);
  C.appendLog(root, 'orchestrator (resume)', 'state.md', 'state.md', `resumed in session ${session}`);
  return { exit: 0, out: { ok: true, resumed: true, root, ...facts, current_branch: st.fields.branch, state: st.fields, tools: toolFacts() } };
}

module.exports = { parseRepoUrl, initRun, resumeRun, repoFacts, toolFacts, DEFAULT_CAPS };
