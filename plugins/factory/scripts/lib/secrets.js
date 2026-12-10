'use strict';
// Secret detection: by file name (cheap, used on every tool call) and by content
// (used on staged diffs at commit time). High-signal patterns only, to avoid noise.

const SAFE_SUFFIX = /\.(example|sample|template|dist|defaults?|schema|tpl)$/i;

function isSecretPath(p) {
  if (!p || typeof p !== 'string') return false;
  const base = p.replace(/\\/g, '/').split('/').pop();
  if (!base) return false;
  if (/^\.env(\..+)?$/i.test(base) && !SAFE_SUFFIX.test(base)) return true;
  if (/\.(pem|key|p12|pfx|jks|keystore|tfstate|tfvars|ppk|asc|gpg)$/i.test(base) && !SAFE_SUFFIX.test(base)) return true;
  if (/^id_(rsa|dsa|ecdsa|ed25519)$/i.test(base)) return true;
  if (/^(\.netrc|_netrc|\.pgpass|\.npmrc|\.pypirc|\.git-credentials|\.credentials\.json|\.htpasswd)$/i.test(base)) return true;
  if (/^(credentials|secrets?)(\.[a-z0-9]+)?$/i.test(base) && !SAFE_SUFFIX.test(base)) return true;
  if (/^service[-_]?account.*\.json$/i.test(base)) return true;
  if (/^(appsettings\.(production|staging)\.json|settings\.secret.*)$/i.test(base)) return true;
  return false;
}

const CONTENT_PATTERNS = [
  ['private key', /-----BEGIN (RSA |EC |DSA |OPENSSH |PGP |ENCRYPTED )?PRIVATE KEY( BLOCK)?-----/],
  ['AWS access key', /\b(AKIA|ASIA)[0-9A-Z]{16}\b/],
  ['GitHub token', /\b(gh[pousr]_[A-Za-z0-9]{36,}|github_pat_[A-Za-z0-9_]{60,})\b/],
  ['GitLab token', /\bglpat-[A-Za-z0-9_-]{20,}\b/],
  ['Slack token', /\bxox[abpors]-[A-Za-z0-9-]{10,}\b/],
  ['Stripe live key', /\b(sk|rk)_live_[A-Za-z0-9]{20,}\b/],
  ['Google API key', /\bAIza[0-9A-Za-z_-]{35}\b/],
  ['Anthropic/OpenAI key', /\bsk-(ant-)?[A-Za-z0-9_-]{32,}\b/],
  ['JWT', /\beyJ[A-Za-z0-9_-]{10,}\.eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\b/],
  ['connection string with password', /\b[a-z][a-z0-9+.-]*:\/\/[^\s:/@'"]+:[^\s@'"$<{]{6,}@[^\s'"]+/i],
];

const LOCAL_DSN = /@(localhost|127\.0\.0\.1|0\.0\.0\.0|\[::1\]|db|database|postgres|mysql|mongo|redis|host\.docker\.internal)\b|:(password|secret|changeme|postgres|test|example|pass)@|\$\{|example\.(com|org)/i;

// Scan the ADDED lines of a unified diff. Returns [{file, kind, line}].
function scanDiff(diffText) {
  const hits = [];
  let file = '';
  for (const line of String(diffText || '').split(/\r?\n/)) {
    const f = /^\+\+\+ b\/(.*)$/.exec(line);
    if (f) {
      file = f[1];
      continue;
    }
    if (!line.startsWith('+') || line.startsWith('+++')) continue;
    for (const [kind, re] of CONTENT_PATTERNS) {
      if (re.test(line)) {
        // Local/test connection strings are normal in fixtures and compose files.
        if (kind.startsWith('connection') && LOCAL_DSN.test(line)) continue;
        hits.push({ file, kind, line: line.slice(1, 120) });
        break;
      }
    }
  }
  return hits;
}

module.exports = { isSecretPath, scanDiff, SAFE_SUFFIX };
