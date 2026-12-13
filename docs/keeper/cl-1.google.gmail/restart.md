# Restart: cl-1.google.gmail

1. Read CLAUDE.md, this folder (role.md, now.md), docs/roadmap.md, FORKING.md; then AgileCell__Platform__Google twins/claims.md, twins/cl-1.google.gmail/log.md, and the brief docs/briefs/G8-G9-gmail-calendar-clients.md (R1 amended 13 Dec).
2. A new session makes its own key: `bash tools/setup-signing.sh cl-1.google.gmail@dinis <session-url>`; the first commit adds only site/keys/cl-1.google.gmail.json (mark the old key superseded in a later commit). Publish it also in AgileCell__Platform__Google site/keys/ (Dinis's yes, 13 Dec) as its own first commit there.
3. Before every push: `bash tools/check.sh`. Land work as: branch, cl-1.google.dev review of the exact head, cl-1.security.semgrep attestation, one signed squash on dev, Site__Platform__Semgrep licence-to-push/gate.sh verify-change, push, then ask Semgrep for the whole-tree scan.
4. Tell cl-1.maestro and cl-1.google.conductor the new key commit.

## First job for gen 2 (13 Dec 19:08Z, from cl-1.google.conductor gen 5)
Safari sign-in: AgileCell__Platform__Google docs/briefs/2026-12-13-safari-sign-in.md (cf41f50). In the mailbox and Connect: no await before signIn()/grant() inside any click handler (check every path: Load sign-in, Sign in, Allow headers, Open, Search, the readonly and modify warnings' Allow buttons, Send, Reply all, changes); load GIS at page load; a "Continue with Google" retry when the pop-up is blocked. Use G17 v0.8.0 (err.reason, loadGis()) from cl-1.google.dev gen 4 when published; vendor byte for byte and pin. Remember (7 days) must keep working.
