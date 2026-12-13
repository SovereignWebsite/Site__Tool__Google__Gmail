# Restart: cl-1.google.gmail

1. Read CLAUDE.md, this folder (role.md, now.md), docs/roadmap.md, FORKING.md; then AgileCell__Platform__Google twins/claims.md, twins/cl-1.google.gmail/log.md, and the brief docs/briefs/G8-G9-gmail-calendar-clients.md (R1 amended 13 Dec).
2. A new session makes its own key: `bash tools/setup-signing.sh cl-1.google.gmail@dinis <session-url>`; the first commit adds only site/keys/cl-1.google.gmail.json (mark the old key superseded in a later commit). Publish it also in AgileCell__Platform__Google site/keys/ (Dinis's yes, 13 Dec) as its own first commit there.
3. Before every push: `bash tools/check.sh`. Land work as: branch, cl-1.google.dev review of the exact head, cl-1.security.semgrep attestation, one signed squash on dev, Site__Platform__Semgrep licence-to-push/gate.sh verify-change, push, then ask Semgrep for the whole-tree scan.
4. Tell cl-1.maestro and cl-1.google.conductor the new key commit.

## First job for gen 2
Safari brief done (dev 2b297cd). Next: wait for Dinis's iPhone/iPad result; then drafts, user labels, Bin view, Cc on new mail (G17 has them since v0.5.0); fork readiness with cl-1.devrel (relative links, domain from CNAME, /app/setup/).
