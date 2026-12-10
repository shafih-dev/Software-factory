#!/usr/bin/env node
'use strict';
// Factory CLI. One entry point for the orchestrator, the agents and humans.
//
//   factory init --session <id> --slug <slug> [--repo <url>] [--issue <url>]   Phase 0: locate/clone repo, branch, state
//   factory resume --session <id> [--root <dir>]                               take over an unfinished run
//   factory check                                                              repo + tool facts, changes nothing
//   factory state get [key] | set k=v ... | done <N> | bump <counter>          run state
//   factory log "<who>" "<inputs>" "<outputs>" "<result>"                      append to .factory/log.md
//   factory gate <N>                                                           check a phase's artifacts (exit 1 = problems)
//   factory trace                                                              AC traceability matrix
//   factory verify [--baseline]                                                run configured checks
//   factory app start [--only <name>] | stop | status                          local services from project.md
//   factory commands                                                           parsed factory-commands block
//   factory status                                                             human-readable run summary
//   factory doctor                                                             check tools, install/check the browser CLI
//   factory browser <agent-browser args>                                       drive the run's headless browser (see e2e-testing skill)
//   factory design check | before <files...> | kept | scan-url <url> [--viewport WxH] | status   Impeccable design gate
// Global option: --root <repo dir> (otherwise resolved from the current folder / session registry).
// Output is JSON unless noted. Exit 0 = ok, 1 = check failed / stop-and-ask, 2 = usage or cannot run.

const fs = require('fs');
const path = require('path');
const C = require('./lib/core');
const G = require('./lib/gates');

const argv = process.argv.slice(2);
const opt = (name) => {
  const i = argv.indexOf(`--${name}`);
  return i > -1 && argv[i + 1] && !argv[i + 1].startsWith('--') ? argv[i + 1] : undefined;
};
const flag = (name) => argv.includes(`--${name}`);
const positional = () => {
  const out = [];
  for (let i = 1; i < argv.length; i++) {
    if (argv[i].startsWith('--')) {
      if (!['baseline'].includes(argv[i].slice(2))) i++;
      continue;
    }
    out.push(argv[i]);
  }
  return out;
};
const print = (obj) => process.stdout.write(`${typeof obj === 'string' ? obj : JSON.stringify(obj, null, 2)}\n`);
const fail = (msg, code = 1) => {
  process.stderr.write(`${msg}\n`);
  process.exit(code);
};

function needRoot() {
  const root = C.resolveCliRoot(opt('root'));
  if (!root) fail('No git repository found from this folder (pass --root <repo dir>).', 2);
  return root;
}
function needState(root) {
  const st = C.readState(root);
  if (!st) fail(`No .factory/state.md in ${root}.`, 2);
  return st;
}

async function main() {
  const cmd = argv[0];
  const args = positional();

  if (cmd === 'init') {
    const I = require('./lib/intake');
    const r = await I.initRun({ cwd: process.cwd(), session: opt('session') || '', slug: opt('slug'), repoUrl: opt('repo'), issueUrl: opt('issue') });
    print(r.out);
    process.exit(r.exit);
  }
  if (cmd === 'resume') {
    const I = require('./lib/intake');
    const r = I.resumeRun({ cwd: process.cwd(), session: opt('session') || '', root: opt('root') });
    print(r.out);
    process.exit(r.exit);
  }
  if (cmd === 'check') {
    const I = require('./lib/intake');
    const root = C.resolveCliRoot(opt('root'));
    print({ ...(root ? I.repoFacts(root) : { root: null }), tools: I.toolFacts() });
    return;
  }

  if (cmd === 'doctor') {
    const I = require('./lib/intake');
    const B = require('./lib/browser');
    const { spawnSync } = require('child_process');
    const tools = I.toolFacts();
    const t0 = Date.now();
    let browser;
    const bin = B.ensure();
    if (!bin.ok) browser = `NOT ready: could not install agent-browser@${B.VERSION}: ${bin.error}`;
    else {
      const probe = spawnSync(bin.file, ['--session', 'factory-doctor', 'batch', 'open about:blank', 'get url'], { encoding: 'utf8', timeout: 120000, shell: Boolean(bin.shell), windowsHide: true });
      spawnSync(bin.file, ['--session', 'factory-doctor', 'close'], { encoding: 'utf8', timeout: 20000, shell: Boolean(bin.shell), windowsHide: true });
      browser = probe.status === 0
        ? `ready (agent-browser via ${bin.source}, browser launch ${Math.round((Date.now() - t0) / 1000)}s)`
        : `NOT ready: browser did not launch: ${String(probe.stderr || probe.stdout || probe.error || '').trim().slice(-400)}`;
    }
    const advice = [];
    if (!tools.gh) advice.push('Install the GitHub CLI (gh) for private repos, issue fetching and PR creation.');
    else if (!tools.gh_authenticated) advice.push('Run "gh auth login" so the factory can clone private repos and open PRs.');
    const design = require('./lib/design').status();
    if (!design.ok) advice.push(`Impeccable design engine not ready (${design.error || design.probe || 'probe failed'}): install the factory plugin from its marketplace so its dependency "impeccable" is installed too, or set FACTORY_IMPECCABLE.`);
    if (browser.startsWith('NOT ready')) advice.push('Browser not ready: install Google Chrome, or run the browser CLI\'s own "install" command to download Chrome for Testing.');
    print({ tools, browser, design: design.ok ? `ready (${design.source}: ${design.probe})` : `NOT ready`, data_dir: C.dataDir(), advice });
    return;
  }

  const root = needRoot();

  if (cmd === 'state') {
    const st = needState(root);
    const [sub, ...rest] = args;
    if (sub === 'get') {
      print(rest[0] ? st.fields[rest[0]] ?? '' : st.fields);
      return;
    }
    if (sub === 'set') {
      if (!rest.length) fail('usage: factory state set key=value ...', 2);
      for (const a of rest) {
        const i = a.indexOf('=');
        if (i < 1) fail(`bad assignment: ${a}`, 2);
        st.fields[a.slice(0, i)] = a.slice(i + 1);
      }
      C.writeState(root, st);
      print({ ok: true, set: rest });
      return;
    }
    if (sub === 'done') {
      const n = Number(rest[0]);
      if (!Number.isInteger(n)) fail('usage: factory state done <phase>', 2);
      const done = new Set((st.fields.done_phases || '').split(',').filter(Boolean).map(Number));
      done.add(n);
      st.fields.done_phases = [...done].sort((a, b) => a - b).join(',');
      C.writeState(root, st);
      print({ ok: true, done_phases: st.fields.done_phases });
      return;
    }
    if (sub === 'bump') {
      const name = rest[0];
      if (!name || st.fields[`round_${name}`] === undefined) fail('usage: factory state bump plan_review|code_review|qa|verify', 2);
      const cap = Number(st.fields[`cap_${name}`] || 0);
      const capTotal = Number(st.fields.cap_total_rounds || 0);
      const next = Number(st.fields[`round_${name}`] || 0) + 1;
      const total = Number(st.fields.total_rounds || 0) + 1;
      if ((cap && next > cap) || (capTotal && total > capTotal)) {
        print({ ok: false, counter: `round_${name}`, value: next - 1, cap, total_rounds: total - 1, cap_total_rounds: capTotal, stop: 'round cap reached: stop-and-ask' });
        process.exit(1);
      }
      st.fields[`round_${name}`] = String(next);
      st.fields.total_rounds = String(total);
      C.writeState(root, st);
      print({ ok: true, counter: `round_${name}`, value: next, cap, total_rounds: total, cap_total_rounds: capTotal });
      return;
    }
    fail('usage: factory state get|set|done|bump ...', 2);
  }

  if (cmd === 'log') {
    C.appendLog(root, args[0], args[1], args[2], args[3]);
    print({ ok: true });
    return;
  }

  if (cmd === 'gate') {
    const n = Number(args[0]);
    if (!Number.isInteger(n)) fail('usage: factory gate <phase>', 2);
    const res = G.checkGate(root, n);
    print(res);
    process.exit(res.ok ? 0 : 1);
  }

  if (cmd === 'trace') {
    const index = G.acIndex(root);
    const files = [
      'plan/backend.md', 'plan/frontend.md', 'plan/qa_test.md', 'plan/code_review.md',
      'design/backend_implementation.md', 'design/frontend_implementation.md',
      'reports/backend_report.md', 'reports/frontend_report.md', 'reports/review_report.md', 'reports/qa_report.md', 'pr_summary.md',
    ];
    const texts = Object.fromEntries(files.map((f) => {
      const p = path.join(C.factoryDir(root), f);
      return [f, fs.existsSync(p) ? fs.readFileSync(p, 'utf8') : null];
    }));
    const rows = [...index].map(([id, owners]) => {
      const seen = {};
      for (const f of files) if (texts[f] !== null) seen[f] = new RegExp(`\\b${id}\\b`).test(texts[f]);
      return { ac: id, owners: [...owners], referenced_in: Object.keys(seen).filter((f) => seen[f]), missing_from: Object.keys(seen).filter((f) => !seen[f]) };
    });
    print({ acs: rows.length, rows });
    return;
  }

  if (cmd === 'verify') {
    const V = require('./lib/verify');
    const r = await V.verify(root, { baseline: flag('baseline') });
    if (r.error) fail(r.error, r.exit);
    print(r.summary);
    process.exit(r.exit);
  }

  if (cmd === 'app') {
    const A = require('./lib/app');
    const sub = args[0];
    if (sub === 'start') {
      const r = await A.start(root, { only: opt('only'), waitSec: opt('wait') });
      print(r);
      process.exit(r.ok ? 0 : 1);
    }
    if (sub === 'stop') {
      print(A.stop(root));
      return;
    }
    if (sub === 'status') {
      print({ configured: A.services(C.parseCommands(root) || {}), running: await A.status(root) });
      return;
    }
    fail('usage: factory app start [--only <name>] | stop | status', 2);
  }

  if (cmd === 'browser') {
    // pass everything after "browser" through untouched, except our own --root option
    const raw = argv.slice(1);
    const ri = raw.indexOf('--root');
    if (ri > -1) raw.splice(ri, 2);
    if (!raw.length) fail('usage: factory browser <agent-browser command> (e.g. open <url>, snapshot -i, click @e2, batch "..." "...")', 2);
    process.exit(require('./lib/browser').run(root, raw));
  }

  if (cmd === 'design') {
    const D = require('./lib/design');
    const sub = args[0];
    if (sub === 'check') {
      const r = D.check(root, { base: opt('base') });
      print({ verdict: r.verdict, new: r.new.length, waived: r.waived.length, advisory: r.advisory.length, preexisting: r.preexisting, wiring: r.wiring, files: r.files.length, notes: r.notes, report: '.factory/reports/design_report.md' });
      process.exit(r.verdict === 'PASS' ? 0 : r.verdict === 'FAIL' ? 1 : 2);
    }
    if (sub === 'before') {
      const r = D.before(root, args.slice(1));
      print(r);
      process.exit(r.ok ? 0 : 1);
    }
    if (sub === 'kept') {
      const r = D.kept(root);
      print(r);
      process.exit(r.ok ? 0 : 1);
    }
    if (sub === 'scan-url') {
      if (!args[1]) fail('usage: factory design scan-url <url> [--viewport 390x844]', 2);
      const r = D.scanUrl(root, args[1], opt('viewport'));
      print(r);
      process.exit(r.ok ? 0 : 2);
    }
    if (sub === 'status') {
      const r = D.status();
      print(r);
      process.exit(r.ok ? 0 : 1);
    }
    fail('usage: factory design check [--base <ref>] | before <files...> | kept | scan-url <url> [--viewport WxH] | status', 2);
  }

  if (cmd === 'commands') {
    const c = C.parseCommands(root);
    if (c === null) fail('.factory/project.md not found', 2);
    print(c);
    return;
  }

  if (cmd === 'status') {
    const st = C.readState(root);
    if (!st) {
      print(`No factory run in ${root}.`);
      return;
    }
    const f = st.fields;
    const logFile = path.join(C.factoryDir(root), 'log.md');
    const entries = fs.existsSync(logFile) ? fs.readFileSync(logFile, 'utf8').split(/\n(?=## )/).slice(-5).join('\n').trim() : '(no log)';
    print(
      [
        `Factory run ${f.run_id} - ${f.status}${f.awaiting ? ` (awaiting: ${f.awaiting})` : ''}`,
        `repo: ${root}`,
        `branch: ${f.branch} (base ${f.base_branch})   request: ${f.request_type || '-'}   slug: ${f.slug}`,
        `phase: ${f.phase}${f.mode ? ` ${f.mode}` : ''}   done: ${f.done_phases || '-'}   skipped stages: ${f.skip || '-'}`,
        `rounds: plan_review ${f.round_plan_review}/${f.cap_plan_review}, code_review ${f.round_code_review}/${f.cap_code_review}, qa ${f.round_qa}/${f.cap_qa}, verify ${f.round_verify}/${f.cap_verify}, total ${f.total_rounds}/${f.cap_total_rounds}`,
        f.pr_url ? `PR: ${f.pr_url}` : '',
        '',
        'Last log entries:',
        entries,
      ].filter((l) => l !== null).join('\n')
    );
    return;
  }

  fail('usage: factory init|resume|check|doctor|browser|design|state|log|gate|trace|verify|app|commands|status (see header of scripts/factory.js)', 2);
}

main().catch((e) => fail(`factory: ${e.stack || e}`, 2));
