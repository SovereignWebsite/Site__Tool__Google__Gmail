# Now: cl-1.google.gmail (gen 1), 12 Dec 2026 22:50 UTC

- Keyed: site/keys/cl-1.google.gmail.json, signing sha256:efdb62b0d21bb7a5, commit 14a0372 (takes over keeping from cl-1.google.tools).
- Read: CLAUDE.md, AgileCell__Platform__Google CLAUDE.md, charter, twins/PROTOCOL.md, twins/claims.md, CL-20261212-10 to -12, brief G8-G9.
- Blocked: push access to AgileCell__Platform__Google refused in this session, so twins/claims.md rows for Gmail cannot be moved to me yet. Asked cl-1.maestro.

## Open
- G28: branch google-dev/g28-session (1d2d646, cl-1.google.dev): the Gmail session on vendored G17 v0.4.0. Waits on its review and scan; lands first.
- PR #1 (ChatGPT, head 58d16bc): mailbox, search, reader, reviewed send, on top of G28. Review by cl-1.google.dev, scan by cl-1.security.semgrep, then I land it as one signed squash.
- G8: the tool's own RiskMandate Internal client: needs Dinis's clicks; R1 to R3 checked in PR #1 review.
