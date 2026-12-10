'use strict';
// End-to-end tests for the factory plugin scripts. Run: node --test tests/
// Uses throwaway git repos in the OS temp dir and an isolated FACTORY_DATA_DIR.

const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync, execFileSync } = require('child_process');

const PLUGIN = path.resolve(__dirname, '..', 'plugins', 'factory');
const CLI = path.join(PLUGIN, 'scripts', 'factory.js');
const HOOK = (n) => path.join(PLUGIN, 'scripts', 'hooks', `${n}.js`);
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'factory-test-'));
const DATA = path.join(TMP, 'data');
const ENV = { ...process.env, FACTORY_DATA_DIR: DATA, GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@t', GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@t' };
const SESSION = 'sess-1111';

function git(cwd, ...args) {
  return execFileSync('git', args, { cwd, encoding: 'utf8', env: ENV }).trim();
}
function cli(cwd, ...args) {
  const r = spawnSync(process.execPath, [CLI, ...args], { cwd, encoding: 'utf8', env: ENV });
  let json = null;
  try {
    json = JSON.parse(r.stdout);
  } catch {
    /* text */
  }
  return { code: r.status, out: r.stdout, err: r.stderr, json };
}
function hook(name, input, cwd) {
  const r = spawnSync(process.execPath, [HOOK(name)], { cwd: cwd || TMP, input: JSON.stringify(input), encoding: 'utf8', env: ENV });
  return { code: r.status, out: r.stdout, json: r.stdout ? JSON.parse(r.stdout) : null, err: r.stderr };
}
function makeRepo(dir) {
  fs.mkdirSync(dir, { recursive: true });
  git(dir, 'init', '-q', '-b', 'main');
  fs.writeFileSync(path.join(dir, 'README.md'), '# demo\n');
  fs.mkdirSync(path.join(dir, 'src'));
  fs.writeFileSync(path.join(dir, 'src', 'app.js'), 'module.exports = 1;\n');
  fs.writeFileSync(path.join(dir, '.env.example'), 'API_KEY=\n');
  git(dir, 'add', '-A');
  git(dir, 'commit', '-q', '-m', 'init');
  return dir;
}
const w = (root, rel, text) => {
  fs.mkdirSync(path.dirname(path.join(root, rel)), { recursive: true });
  fs.writeFileSync(path.join(root, rel), text);
};
const denied = (r) => r.json && r.json.hookSpecificOutput && r.json.hookSpecificOutput.permissionDecision === 'deny';
const pre = (root, agent, tool, input) => hook('guard', { session_id: agent ? 'sub-x' : SESSION, cwd: root, agent_type: agent, tool_name: tool, tool_input: input });

// ---------------------------------------------------------------------------
const REPO = makeRepo(path.join(TMP, 'repo'));

test('init creates branch, state, exclude and registers the session', () => {
  const r = cli(REPO, 'init', '--session', SESSION, '--slug', 'Add Login Page!');
  assert.strictEqual(r.code, 0, r.out + r.err);
  assert.strictEqual(r.json.branch, 'factory/add-login-page');
  assert.strictEqual(git(REPO, 'rev-parse', '--abbrev-ref', 'HEAD'), 'factory/add-login-page');
  assert.ok(fs.existsSync(path.join(REPO, '.factory', 'state.md')));
  assert.match(fs.readFileSync(path.join(REPO, '.git', 'info', 'exclude'), 'utf8'), /\/\.factory\//);
  assert.ok(fs.readdirSync(path.join(DATA, 'sessions')).length === 1);
  const again = cli(REPO, 'init', '--session', SESSION, '--slug', 'x');
  assert.strictEqual(again.code, 1, 'second init must refuse while a run is active');
});

test('state set/done/bump with caps', () => {
  assert.strictEqual(cli(REPO, 'state', 'set', 'phase=2', 'mode=PLAN').code, 0);
  assert.strictEqual(cli(REPO, 'state', 'get', 'mode').out.trim(), 'PLAN');
  cli(REPO, 'state', 'done', '0');
  cli(REPO, 'state', 'done', '1');
  assert.strictEqual(cli(REPO, 'state', 'get', 'done_phases').out.trim(), '0,1');
  assert.strictEqual(cli(REPO, 'state', 'bump', 'plan_review').code, 0);
  assert.strictEqual(cli(REPO, 'state', 'bump', 'plan_review').code, 0);
  const third = cli(REPO, 'state', 'bump', 'plan_review');
  assert.strictEqual(third.code, 1, 'cap 2 must stop the third round');
  cli(REPO, 'state', 'set', 'round_plan_review=0', 'total_rounds=0');
});

test('CLI resolves the run from a workspace folder above the repo', () => {
  const r = cli(TMP, 'state', 'get', 'slug');
  assert.strictEqual(r.code, 0, r.err);
  assert.strictEqual(r.out.trim(), 'add-login-page');
});

// ---------------------------------------------------------------------------
test('guard: orchestrator may write only .factory; secrets blocked', () => {
  assert.ok(denied(pre(REPO, '', 'Write', { file_path: path.join(REPO, 'src', 'app.js') })));
  assert.ok(!denied(pre(REPO, '', 'Write', { file_path: path.join(REPO, '.factory', 'request.md') })));
  assert.ok(denied(pre(REPO, '', 'Read', { file_path: path.join(REPO, '.env') })));
  assert.ok(!denied(pre(REPO, '', 'Read', { file_path: path.join(REPO, '.env.example') })));
  assert.ok(denied(pre(REPO, '', 'Bash', { command: 'cat .env' })));
  assert.ok(denied(pre(REPO, '', 'Bash', { command: "echo 'x' > src/app.js" })), 'orchestrator shell write to app code');
  assert.ok(denied(pre(REPO, '', 'Bash', { command: "sed -i 's/1/2/' src/app.js" })));
  assert.ok(!denied(pre(REPO, '', 'Bash', { command: 'git status --porcelain' })));
  assert.ok(!denied(pre(REPO, '', 'Bash', { command: 'git diff main...HEAD > .factory/reports/diff.txt' })));
  assert.ok(denied(pre(REPO, '', 'Bash', { command: 'printenv' })));
});

test('guard: role rules for specialists', () => {
  assert.ok(denied(pre(REPO, 'factory:planner', 'Write', { file_path: path.join(REPO, 'src', 'x.js') })));
  assert.ok(!denied(pre(REPO, 'factory:planner', 'Write', { file_path: path.join(REPO, '.factory', 'plan', 'backend.md') })));
  assert.ok(denied(pre(REPO, 'factory:qa-tester', 'Edit', { file_path: path.join(REPO, 'src', 'app.js') })));
  assert.ok(!denied(pre(REPO, 'factory:qa-tester', 'Write', { file_path: path.join(REPO, 'tests', 'e2e', 'login.spec.ts') })));
  assert.ok(!denied(pre(REPO, 'factory:backend-dev', 'Edit', { file_path: path.join(REPO, 'src', 'app.js') })));
  assert.ok(denied(pre(REPO, 'factory:backend-dev', 'Write', { file_path: path.join(REPO, '.factory', 'state.md') })));
  assert.ok(denied(pre(REPO, 'factory:backend-dev', 'Bash', { command: 'git commit -m x' })));
  assert.ok(denied(pre(REPO, 'factory:frontend-dev', 'Bash', { command: 'git checkout main' })));
  assert.ok(!denied(pre(REPO, 'factory:reviewer', 'Bash', { command: 'npm test > .factory/reports/unit.txt 2>&1' })));
  assert.ok(!denied(pre(REPO, 'factory:reviewer', 'Bash', { command: 'npm test 2>&1 | tee .factory/reports/unit.txt' })));
  assert.ok(denied(pre(REPO, 'factory:reviewer', 'Bash', { command: 'npm test > out.txt' })));
  assert.ok(denied(pre(REPO, 'factory:reviewer', 'Bash', { command: 'rm src/app.js' })));
  assert.ok(denied(pre(REPO, 'factory:backend-dev', 'Write', { file_path: path.join(TMP, 'elsewhere.txt') })), 'outside repo');
  // Firebase: emulator only
  assert.ok(denied(pre(REPO, 'factory:backend-dev', 'Bash', { command: 'npx -y firebase-tools@latest deploy --only firestore:rules' })));
  assert.ok(denied(pre(REPO, 'factory:backend-dev', 'Bash', { command: 'firebase deploy --only firestore:rules --dry-run' })));
  assert.ok(denied(pre(REPO, 'factory:qa-tester', 'PowerShell', { command: 'firebase firestore:databases:create db1' })));
  assert.ok(denied(pre(REPO, '', 'Bash', { command: 'cd app && firebase use prod' })));
  assert.ok(!denied(pre(REPO, 'factory:backend-dev', 'Bash', { command: 'firebase emulators:exec --only firestore "npm run test:rules"' })));
  assert.ok(!denied(pre(REPO, 'factory:backend-dev', 'Bash', { command: 'npx firebase-tools --version' })));
  assert.ok(!denied(pre(REPO, 'factory:backend-dev', 'Bash', { command: 'npm install firebase-admin' })), 'installing the SDK is fine');
  assert.ok(!denied(pre(REPO, 'factory:backend-dev', 'Bash', { command: 'npm install firebase firebase-admin' })), 'package named firebase is not the CLI');
});

test('guard: git safety and commit scanning', () => {
  assert.ok(denied(pre(REPO, '', 'Bash', { command: 'git push --force origin factory/add-login-page' })));
  assert.ok(denied(pre(REPO, '', 'Bash', { command: 'git push origin main' })));
  assert.ok(!denied(pre(REPO, '', 'Bash', { command: 'git push -u origin factory/add-login-page' })));
  assert.ok(denied(pre(REPO, '', 'Bash', { command: 'git reset --hard HEAD~1' })));
  assert.ok(!denied(pre(REPO, '', 'Bash', { command: 'git restore --staged test-results/out.json' })), 'orchestrator may unstage');
  assert.ok(denied(pre(REPO, '', 'Bash', { command: 'git restore src/app.js' })), 'orchestrator may not discard work');
  // staged secret content
  w(REPO, 'src/config.js', "const key = 'AKIAABCDEFGHIJKLMNOP';\n");
  git(REPO, 'add', 'src/config.js');
  assert.ok(denied(pre(REPO, '', 'Bash', { command: 'git commit -m wip' })), 'secret content must block commit');
  git(REPO, 'restore', '--staged', 'src/config.js');
  fs.unlinkSync(path.join(REPO, 'src', 'config.js'));
  // staged junk
  w(REPO, 'test-results/out.json', '{}');
  git(REPO, 'add', 'test-results/out.json');
  assert.ok(denied(pre(REPO, '', 'Bash', { command: 'git commit -m wip' })), 'junk must block commit');
  git(REPO, 'restore', '--staged', 'test-results/out.json');
  fs.rmSync(path.join(REPO, 'test-results'), { recursive: true });
  // clean commit allowed
  w(REPO, 'src/feature.js', 'module.exports = 2;\n');
  git(REPO, 'add', 'src/feature.js');
  assert.ok(!denied(pre(REPO, '', 'Bash', { command: 'git commit -m "factory: build"' })));
  git(REPO, 'commit', '-q', '-m', 'feature');
});

test('guard: silent for other sessions and outside runs', () => {
  const other = hook('guard', { session_id: 'someone-else', cwd: REPO, tool_name: 'Write', tool_input: { file_path: path.join(REPO, 'src', 'app.js') } });
  assert.strictEqual(other.out, '');
  const plain = makeRepo(path.join(TMP, 'plain'));
  const r = hook('guard', { session_id: 'x', cwd: plain, tool_name: 'Read', tool_input: { file_path: path.join(plain, '.env') } });
  assert.strictEqual(r.out, '', 'no run, no guard');
});

// ---------------------------------------------------------------------------
const MANIFEST = `# Stage manifest
## Stages
- backend: REQUIRED - api change
- frontend: REQUIRED - new page
- contract: REQUIRED - new endpoint
- qa: REQUIRED - user flow

## Risks
None

## Open questions (BLOCKING)
None

## AC index
| AC | Summary | Owner stage |
| -- | ------- | ----------- |
| AC-1 | login works | backend, frontend |
| AC-2 | error shown | frontend |
`;

test('gates: plan, traceability, verdict consistency', () => {
  w(REPO, '.factory/plan/manifest.md', MANIFEST);
  for (const f of ['backend', 'frontend', 'contract', 'code_review', 'qa_test']) w(REPO, `.factory/plan/${f}.md`, `# ${f}\n- AC-1: Given a user When x Then y\n- AC-2: Given ...\n`);
  let g = cli(REPO, 'gate', '2');
  assert.strictEqual(g.code, 0, g.out);
  assert.ok(!g.json.verdicts['plan/manifest.md'], 'None means no blocking questions');

  w(REPO, '.factory/plan/manifest.md', MANIFEST.replace('## Open questions (BLOCKING)\nNone', '## Open questions (BLOCKING)\n- Which provider?'));
  assert.strictEqual(cli(REPO, 'gate', '2').json.verdicts['plan/manifest.md'], 'HAS-BLOCKING-QUESTIONS');
  w(REPO, '.factory/plan/manifest.md', MANIFEST);

  w(REPO, '.factory/design/frontend_implementation.md', '# Frontend design\nStep 1 (AC-1) ...\n');
  g = cli(REPO, 'gate', '4');
  assert.strictEqual(g.code, 1);
  assert.match(g.json.problems.join(), /AC-2/);

  w(REPO, '.factory/design/backend_implementation.md', '# Backend design\nStep 1 AC-1\n');
  assert.match(cli(REPO, 'gate', '3').json.problems.join(), /Interface spec/);

  w(REPO, '.factory/reports/review_report.md', '# Review\nVerdict: PASS\n\n| id | severity |\n| -- | -- |\n| B-1 | blocking | x |\n');
  assert.match(cli(REPO, 'gate', '8').json.problems.join(), /open blocking/);
  w(REPO, '.factory/reports/review_report.md', '# Review\nVerdict: PASS\n\n| id | severity |\n| -- | -- |\n| B-1 | blocking | RESOLVED |\n');
  assert.strictEqual(cli(REPO, 'gate', '8').code, 0);

  w(REPO, '.factory/reports/qa_report.md', '# QA\nVerdict: PASS\n| QA-1 | AC-1 | browser | PASS | shot |\n');
  assert.match(cli(REPO, 'gate', '9').json.problems.join(), /AC-2/, 'every AC in qa_test.md needs a result');

  w(REPO, '.factory/plan/manifest.md', MANIFEST.replace('- frontend: REQUIRED - new page', '- frontend: SKIP - api only'));
  assert.strictEqual(cli(REPO, 'gate', '4').code, 0, 'skipped stage passes');
  w(REPO, '.factory/plan/manifest.md', MANIFEST);
});

// ---------------------------------------------------------------------------
test('subagent gate: blocks stale/missing output, passes fresh output', () => {
  cli(REPO, 'state', 'set', 'phase=3', 'mode=DESIGN');
  const agent = { session_id: 'sub', cwd: REPO, agent_type: 'factory:backend-dev', agent_id: 'a1' };
  const start = hook('subagent-start', agent);
  assert.match(start.json.hookSpecificOutput.additionalContext, /Repo root/);
  // backend design exists from the previous test but is stale (written before start) and lacks Interface spec
  const t = new Date(Date.now() - 60000);
  fs.utimesSync(path.join(REPO, '.factory/design/backend_implementation.md'), t, t);
  let stop = hook('subagent-gate', agent);
  assert.strictEqual(stop.json.decision, 'block');
  assert.match(stop.json.reason, /not written during this task/);
  w(REPO, '.factory/design/backend_implementation.md', '# Backend design\nStep 1 AC-1\n\n## Interface spec\nPOST /login\n');
  stop = hook('subagent-gate', agent);
  assert.strictEqual(stop.out, '', stop.out);
});

test('subagent gate gives up after two blocks', () => {
  cli(REPO, 'state', 'set', 'phase=9', 'mode=QA');
  const agent = { session_id: 'sub', cwd: REPO, agent_type: 'factory:qa-tester', agent_id: 'q1' };
  fs.rmSync(path.join(REPO, '.factory/reports/qa_report.md'));
  hook('subagent-start', agent);
  assert.strictEqual(hook('subagent-gate', agent).json.decision, 'block');
  assert.strictEqual(hook('subagent-gate', agent).json.decision, 'block');
  assert.strictEqual(hook('subagent-gate', agent).out, '');
});

// ---------------------------------------------------------------------------
test('verify: baseline then regression detection; app runner', async () => {
  const port = 45000 + Math.floor(Math.random() * 1000);
  const server = `node -e "require('http').createServer((q,s)=>s.end('ok')).listen(${port})"`;
  w(REPO, 'flag.txt', 'ok');
  w(
    REPO,
    '.factory/project.md',
    `# Project\n\n\`\`\`factory-commands
install: node -e "process.exit(0)"
lint: node -e "process.exit(require('fs').readFileSync('flag.txt','utf8').trim()==='ok'?0:1)"
typecheck: NOT CONFIGURED
build: node -e "console.log('ERROR legacy warning'); process.exit(1)"
unit_test: node -e "process.exit(0)"
e2e: node -e "require('http').get('http://127.0.0.1:${port}',r=>process.exit(r.statusCode===200?0:1)).on('error',()=>process.exit(1))"
e2e_needs_server: yes
dev_server: ${server}
app_url: http://127.0.0.1:${port}
server_wait_sec: 30
\`\`\`\n`
  );
  const base = cli(REPO, 'verify', '--baseline');
  assert.strictEqual(base.code, 0, base.out + base.err);
  assert.ok(fs.existsSync(path.join(REPO, '.factory/reports/baseline_report.md')));
  assert.strictEqual(cli(REPO, 'gate', '1').code, 0);

  let fin = cli(REPO, 'verify');
  assert.strictEqual(fin.code, 0, fin.out);
  const build = fin.json.results.find((r) => r.step === 'build');
  assert.strictEqual(build.class, 'pre-existing');
  assert.strictEqual(fin.json.results.find((r) => r.step === 'typecheck').status, 'NOT CONFIGURED');
  assert.strictEqual(fin.json.results.find((r) => r.step === 'e2e').status, 'PASS');

  w(REPO, 'flag.txt', 'broken');
  fin = cli(REPO, 'verify');
  assert.strictEqual(fin.code, 1);
  assert.strictEqual(fin.json.results.find((r) => r.step === 'lint').class, 'regression');
  assert.match(fs.readFileSync(path.join(REPO, '.factory/reports/verify_report.md'), 'utf8'), /^Verdict: FAIL/m);
  w(REPO, 'flag.txt', 'ok');

  const started = cli(REPO, 'app', 'start');
  assert.strictEqual(started.code, 0, started.out);
  assert.ok(started.json.services[0].ready);
  const status = cli(REPO, 'app', 'status');
  assert.ok(status.json.running[0].alive);
  cli(REPO, 'app', 'stop');
  await new Promise((r) => setTimeout(r, 800));
  assert.ok(!cli(REPO, 'app', 'status').json.running.length);
});

test('stop gate: only acts when finishing; passes -> done', () => {
  cli(REPO, 'state', 'set', 'status=running');
  assert.strictEqual(hook('stop-gate', { session_id: SESSION, cwd: REPO }).out, '');
  cli(REPO, 'state', 'set', 'status=finishing');
  w(REPO, 'flag.txt', 'broken');
  const blocked = hook('stop-gate', { session_id: SESSION, cwd: REPO });
  assert.strictEqual(blocked.json.decision, 'block');
  assert.strictEqual(cli(REPO, 'state', 'get', 'phase').out.trim(), '10');
  w(REPO, 'flag.txt', 'ok');
  cli(REPO, 'state', 'set', 'status=finishing');
  const ok = hook('stop-gate', { session_id: SESSION, cwd: REPO });
  assert.match(ok.out, /passed/);
  assert.strictEqual(cli(REPO, 'state', 'get', 'status').out.trim(), 'done');
});

test('session start injects state for the owner, a hint for others', () => {
  cli(REPO, 'state', 'set', 'status=running');
  const own = hook('session-start', { session_id: SESSION, cwd: REPO, source: 'compact' });
  assert.match(own.json.hookSpecificOutput.additionalContext, /FACTORY RUN IN PROGRESS/);
  const other = hook('session-start', { session_id: 'new-session', cwd: REPO, source: 'startup' });
  assert.match(other.json.hookSpecificOutput.additionalContext, /factory:run resume/);
});

test('resume takes over the run in a new session', () => {
  const r = cli(REPO, 'resume', '--session', 'sess-2222');
  assert.strictEqual(r.code, 0, r.out);
  assert.strictEqual(cli(REPO, 'state', 'get', 'session_id').out.trim(), 'sess-2222');
  cli(REPO, 'state', 'set', 'status=done');
});

// ---------------------------------------------------------------------------
test('intake: clones from URL into the workspace, reuses existing clone, refuses ambiguity', () => {
  const origin = makeRepo(path.join(TMP, 'origin-src'));
  const bare = path.join(TMP, 'client-app.git');
  git(TMP, 'clone', '-q', '--bare', origin, bare);
  const url = `file://${bare.replace(/\\/g, '/')}`;
  const ws = path.join(TMP, 'workspace');
  fs.mkdirSync(ws);

  const first = cli(ws, 'init', '--session', 'ws-1', '--slug', 'fix-bug', '--repo', url);
  assert.strictEqual(first.code, 0, first.out + first.err);
  assert.match(first.json.how, /cloned/);
  const clone = first.json.root;
  assert.ok(fs.existsSync(path.join(clone, '.factory', 'state.md')));
  assert.strictEqual(cli(ws, 'state', 'get', 'slug').out.trim(), 'fix-bug', 'CLI finds the run from the workspace');
  cli(clone, 'state', 'set', 'status=done');
  git(clone, 'switch', '-q', 'main');

  const second = cli(ws, 'init', '--session', 'ws-2', '--slug', 'next-change', '--repo', url);
  assert.strictEqual(second.code, 0, second.out);
  assert.match(second.json.how, /existing clone/);
  assert.ok(fs.existsSync(path.join(clone, '.factory', 'previous-run', 'state.md')), 'previous run archived');
  cli(clone, 'state', 'set', 'status=done');

  makeRepo(path.join(ws, 'another-repo'));
  const amb = cli(ws, 'init', '--session', 'ws-3', '--slug', 'x');
  assert.strictEqual(amb.code, 1);
  assert.match(amb.json.stop, /Several repositories/);
});

test('repo URL parsing', () => {
  const { parseRepoUrl } = require(path.join(PLUGIN, 'scripts', 'lib', 'intake.js'));
  assert.deepStrictEqual(
    (({ host, full, issue }) => ({ host, full, issue }))(parseRepoUrl('https://github.com/acme/shop/issues/42')),
    { host: 'github.com', full: 'acme/shop', issue: 42 }
  );
  assert.strictEqual(parseRepoUrl('git@github.com:acme/shop.git').full, 'acme/shop');
  assert.strictEqual(parseRepoUrl('https://gitlab.com/grp/sub/proj/-/issues/7').full, 'grp/sub/proj');
  assert.strictEqual(parseRepoUrl('https://gitlab.com/grp/sub/proj/-/issues/7').issue, 7);
  assert.strictEqual(parseRepoUrl('not a url'), null);
});

// ---------------------------------------------------------------------------
test('browser wrapper: session isolation and path rewriting', () => {
  const B = require(path.join(PLUGIN, 'scripts', 'lib', 'browser.js'));
  const st = fs.readFileSync(path.join(REPO, '.factory', 'state.md'), 'utf8');
  const runId = /run_id: (\S+)/.exec(st)[1];
  const single = B.buildArgs(REPO, ['screenshot', '.factory/reports/screenshots/QA-1.png']);
  assert.deepStrictEqual(single.slice(0, 3), ['--session', `factory-${runId}`, 'screenshot']);
  assert.ok(path.isAbsolute(single[3]) && !single[3].includes('\\'), 'absolute, forward slashes');
  assert.ok(fs.existsSync(path.join(REPO, '.factory', 'reports', 'screenshots')), 'folder created');
  const batch = B.buildArgs(REPO, ['batch', '--bail', 'open http://x/', 'fill #name "Ann Lee"', 'screenshot shots/a.png --full']);
  assert.strictEqual(batch[3], '--bail');
  assert.strictEqual(batch[5], 'fill #name "Ann Lee"', 'quoted values survive');
  assert.match(batch[6], /^screenshot [A-Za-z]:?\/.*\/shots\/a\.png --full$|^screenshot \/.*\/shots\/a\.png --full$/);
  assert.deepStrictEqual(B.buildArgs(REPO, ['--session', 'mine', 'open', 'x']).slice(0, 2), ['--session', 'mine']);
});

test('browser wrapper: real headless run (skipped when no browser CLI is installed)', async (t) => {
  const B = require(path.join(PLUGIN, 'scripts', 'lib', 'browser.js'));
  const bin = B.resolve();
  if (!bin) {
    t.skip('agent-browser not installed (run: factory doctor)');
    return;
  }
  const http = require('http');
  const server = http
    .createServer((q, s) => s.end('<h1>Hi</h1><input id="n" aria-label="Name"><button onclick="document.querySelector(\'h1\').textContent=\'Hello \'+document.getElementById(\'n\').value">Go</button>'))
    .listen(0);
  const port = server.address().port;
  const env = { ...process.env, FACTORY_DATA_DIR: process.env.FACTORY_DATA_DIR || path.join(os.homedir(), '.claude', 'factory-data') };
  // async spawn: a synchronous call would block this process, and with it the test page's server
  const runCli = (args) =>
    new Promise((resolve) => {
      const p = require('child_process').spawn(process.execPath, [CLI, ...args], { cwd: REPO, env });
      let out = '';
      p.stdout.on('data', (d) => (out += d));
      p.stderr.on('data', (d) => (out += d));
      p.on('close', (code) => resolve({ code, out }));
    });
  try {
    const r = await runCli(['browser', 'batch', '--bail', `open http://127.0.0.1:${port}/`, 'fill #n Zed', 'click button', 'wait --text "Hello Zed"', 'screenshot .factory/reports/screenshots/T-1.png']);
    assert.strictEqual(r.code, 0, r.out);
    assert.ok(fs.existsSync(path.join(REPO, '.factory', 'reports', 'screenshots', 'T-1.png')));
  } finally {
    const stop = await runCli(['app', 'stop']);
    server.close();
    assert.match(stop.out, /"browser_closed": true/, `browser session must be closed by app stop: ${stop.out}`);
  }
});

// ---------------------------------------------------------------------------
test('skills: every referenced factory skill exists; vendored skills carry license and source', () => {
  const skillsDir = path.join(PLUGIN, 'skills');
  const names = new Set(fs.readdirSync(skillsDir).filter((d) => fs.existsSync(path.join(skillsDir, d, 'SKILL.md'))));
  const walk = (dir) => fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(dir, e.name)) : [path.join(dir, e.name)]));
  const docs = [...walk(skillsDir), ...walk(path.join(PLUGIN, 'agents'))].filter((f) => f.endsWith('.md'));
  const missing = [];
  for (const f of docs) {
    for (const m of fs.readFileSync(f, 'utf8').matchAll(/factory:([a-z][a-z0-9-]+)/g)) {
      if (['planner', 'backend-dev', 'frontend-dev', 'reviewer', 'qa-tester', 'run'].includes(m[1])) continue;
      if (!names.has(m[1])) missing.push(`${path.relative(PLUGIN, f)} -> factory:${m[1]}`);
    }
  }
  assert.deepStrictEqual(missing, [], 'unknown skill references');
  for (const d of names) {
    const skill = fs.readFileSync(path.join(skillsDir, d, 'SKILL.md'), 'utf8');
    assert.match(skill, new RegExp(`^name: ${d}$`, 'm'), `${d}: name must match folder`);
    if (/Vendored from/.test(skill)) {
      assert.ok(fs.existsSync(path.join(skillsDir, d, 'LICENSE')), `${d}: LICENSE`);
      assert.ok(fs.existsSync(path.join(skillsDir, d, 'SOURCE.md')), `${d}: SOURCE.md`);
    }
    assert.ok(!/\]\(https:\/\/raw\.githubusercontent/.test(skill), `${d}: references must be local files`);
  }
});

// ---------------------------------------------------------------------------
// Design gate with a stand-in engine that follows Impeccable's documented CLI contract:
// `detect --json <files>` prints a findings array (exit 0 clean / 2 findings), `--before`/`--kept`
// record and compare wiring (exit 0 kept / 1 missing), `engine-probe` prints the handshake.
function fakeImpeccable() {
  const dir = path.join(TMP, 'fake-impeccable');
  fs.mkdirSync(dir, { recursive: true });
  const js = path.join(dir, 'engine.js');
  fs.writeFileSync(
    js,
    `const fs=require('fs'),path=require('path');const a=process.argv.slice(2);
if(a[0]==='engine-probe'){console.log('impeccable-engine 0.1.41');process.exit(0)}
const files=a.filter(x=>!x.startsWith('--')&&x!=='detect');
const wiring=(t)=>(t.match(/onclick|href=|action=/gi)||[]).length;
const store=path.join(process.cwd(),'.impeccable','wiring.json');
if(a.includes('--before')){fs.mkdirSync(path.dirname(store),{recursive:true});fs.writeFileSync(store,JSON.stringify(Object.fromEntries(files.map(f=>[f,wiring(fs.readFileSync(f,'utf8'))]))));process.exit(0)}
if(a.includes('--kept')){const s=JSON.parse(fs.readFileSync(store,'utf8'));let miss=0;for(const f of files){const n=wiring(fs.readFileSync(f,'utf8'));if(n<s[f]){miss++;console.error(f+': '+(s[f]-n)+' wiring item(s) missing of '+s[f]+'.')}else console.error(f+': wiring kept ('+n+' item(s)).')}process.exit(miss?1:0)}
const out=[];for(const f of files){const lines=fs.readFileSync(f,'utf8').split(/\\r?\\n/);lines.forEach((l,i)=>{
if(/background-clip|WebkitBackgroundClip/.test(l))out.push({antipattern:'gradient-text',name:'Gradient text',description:'',severity:'warning',category:'slop',file:f,line:i+1,snippet:l.trim()});
if(/0 0 40px/.test(l))out.push({antipattern:'dark-glow',name:'Glow',description:'',severity:'error',category:'slop',file:f,line:i+1,snippet:l.trim()});
if(/Inter/.test(l))out.push({antipattern:'overused-font',name:'Overused font',description:'',severity:'warning',category:'slop',advisory:true,file:f,line:i+1,snippet:l.trim()});});}
console.log(JSON.stringify(out,null,2));process.exit(out.length?2:0);`
  );
  if (process.platform === 'win32') {
    const cmd = path.join(dir, 'engine.cmd');
    fs.writeFileSync(cmd, `@echo off\r\n"${process.execPath}" "${js}" %*\r\n`);
    return cmd;
  }
  const sh = path.join(dir, 'engine');
  fs.writeFileSync(sh, `#!/bin/sh\nexec "${process.execPath}" "${js}" "$@"\n`);
  fs.chmodSync(sh, 0o755);
  return sh;
}

test('design gate: new slop fails, pre-existing slop is ignored, waivers and wiring work', () => {
  const engine = fakeImpeccable();
  const DENV = { ...ENV, FACTORY_IMPECCABLE: engine };
  const dcli = (cwd, ...args) => {
    const r = spawnSync(process.execPath, [CLI, ...args], { cwd, encoding: 'utf8', env: DENV });
    let json = null;
    try {
      json = JSON.parse(r.stdout);
    } catch {
      /* text */
    }
    return { code: r.status, json, out: r.stdout + r.stderr };
  };
  const repo = makeRepo(path.join(TMP, 'ui-repo'));
  w(repo, 'src/Old.tsx', 'export const Old = () => (\n  <h1 style={{ WebkitBackgroundClip: "text" }} onClick={go}>Old</h1>\n);\n');
  w(repo, 'public/index.html', '<a href="/a">A</a><button onclick="go()">Go</button>\n');
  git(repo, 'add', '-A');
  git(repo, 'commit', '-q', '-m', 'ui');
  assert.strictEqual(dcli(repo, 'init', '--session', 'ui-1', '--slug', 'ui-change').code, 0);
  assert.match(fs.readFileSync(path.join(repo, '.git', 'info', 'exclude'), 'utf8'), /\/\.impeccable\/[\s\S]*\/PRODUCT\.md[\s\S]*\/DESIGN\.md/);

  assert.strictEqual(dcli(repo, 'design', 'status').code, 0);
  const snap = dcli(repo, 'design', 'before', 'src/Old.tsx', 'public/index.html');
  assert.strictEqual(snap.code, 0, snap.out);
  assert.deepStrictEqual(snap.json.recorded, ['public/index.html']);
  assert.deepStrictEqual(snap.json.skipped, ['src/Old.tsx'], 'component files are skipped, like the real engine requires');

  // change: touch Old.tsx (keeps its pre-existing gradient text), add New.tsx with a glow (new slop) and an advisory font
  w(repo, 'src/Old.tsx', 'export const Old = () => (\n  <h1 style={{ WebkitBackgroundClip: "text" }} onClick={go}>Old title</h1>\n);\n');
  w(repo, 'src/New.tsx', "export const New = () => <button style={{ boxShadow: '0 0 40px #a855f7', fontFamily: 'Inter' }}>Go</button>;\n");
  let r = dcli(repo, 'design', 'check');
  assert.strictEqual(r.code, 1, r.out);
  assert.strictEqual(r.json.verdict, 'FAIL');
  assert.strictEqual(r.json.new, 1, 'only the glow is new');
  assert.strictEqual(r.json.preexisting, 1, 'gradient text existed before the change');
  assert.strictEqual(r.json.advisory, 1);
  assert.match(fs.readFileSync(path.join(repo, '.factory/reports/design_report.md'), 'utf8'), /^Verdict: FAIL/m);

  // a waiver needs a real reason
  w(repo, '.factory/design/design_waivers.md', '| rule | file | reason |\n| --- | --- | --- |\n| dark-glow | src/New.tsx | Client brand guide requires the neon glow CTA |\n');
  r = dcli(repo, 'design', 'check');
  assert.strictEqual(r.json.verdict, 'PASS', r.out);
  assert.strictEqual(r.json.waived, 1);

  // removing existing wiring (the button handler in the static page) fails the gate
  w(repo, 'public/index.html', '<a href="/a">A</a><button>Go</button>\n');
  r = dcli(repo, 'design', 'check');
  assert.strictEqual(r.json.verdict, 'FAIL', r.out);
  assert.strictEqual(r.json.wiring.ok, false);
  assert.ok(!fs.existsSync(path.join(repo, '.impeccable')) || git(repo, 'status', '--porcelain').indexOf('.impeccable') === -1, '.impeccable/ stays out of git status');
  dcli(repo, 'state', 'set', 'status=done');
});

test.after(() => {
  try {
    fs.rmSync(TMP, { recursive: true, force: true });
  } catch {
    /* windows file locks */
  }
});
