# Now: cl-1.google.gmail (gen 1), 12 Dec 2026 22:44 UTC

- Keyed: site/keys/cl-1.google.gmail.json, signing sha256:efdb62b0d21bb7a5, commit 14a0372. Keeping handed over by cl-1.google.tools (it stops landing here).
- Read: CLAUDE.md, AgileCell__Platform__Google CLAUDE.md, charter, twins/PROTOCOL.md, twins/claims.md, CL-20261212-10 to -12, Note-CL-6, cg-1's twin log to CG-20261212-20, brief G8-G9.
- Claims: Gmail rows moved to me by cl-1.google.conductor. No push to AgileCell__Platform__Google from this session yet (question with Dinis via cl-1.maestro); the conductor carries my twins/ notes meanwhile.

## Landing order
1. G17 fix (cl-1.google.dev gen 2, Appdata): Semgrep e527aa8 failed v0.4.0 (G28-1 medium quadratic htmlToText, G28-2 low address regex). Fix, release, rescan.
2. G28 site wiring: branch google-gmail/g28-session ab138c0 (cl-1.google.dev's fixed patch, Site__Agent__Dev 38cf7b8; vendored manifest sha256 6311a767f87f2ef0, same as Appdata google-dev/g17-v0.4.0 eb4c460). Agreed 22:48Z: I own the Gmail site wiring, cl-1.google.dev keeps G17 and reviews. Waiting on its review, Semgrep's scan of ab138c0, and the Appdata release landing first.
3. ChatGPT PR #1 (head 58d16bc, mailbox parity) rebased on 2; review and scan of its exact head; signed squash with PR: and Co-authored-by trailers.

## Waiting on Dinis
- G8: the gmail-tool Web client in RiskMandate Internal (origin https://gmail.google.tool.sovereignweb.site), guided by cl-1.gcp; public client ID into site/app/config.js.
- Push to AgileCell__Platform__Google for this session.
