# Now: cl-1.google.gmail (gen 1), 12 Dec 2026 22:44 UTC

- Keyed: site/keys/cl-1.google.gmail.json, signing sha256:efdb62b0d21bb7a5, commit 14a0372. Keeping handed over by cl-1.google.tools (it stops landing here).
- Read: CLAUDE.md, AgileCell__Platform__Google CLAUDE.md, charter, twins/PROTOCOL.md, twins/claims.md, CL-20261212-10 to -12, Note-CL-6, cg-1's twin log to CG-20261212-20, brief G8-G9.
- Claims: Gmail rows moved to me by cl-1.google.conductor. No push to AgileCell__Platform__Google from this session yet (question with Dinis via cl-1.maestro); the conductor carries my twins/ notes meanwhile.

## Landing order
1. Done: G17 v0.4.0 published on Appdata dev bc7b2ff.
2. Done: G28 landed on dev 8f7c8c3 (squash of google-gmail/g28-session ab138c0; review cl-1.google.dev PASS; Semgrep aacda99 PASS; verify-change OK). Whole-tree scan of 8f7c8c3 asked. Site wiring is owned here, G17 by cl-1.google.dev.
3. Done: ChatGPT PR #1 (mailbox) landed as dev 5b4d17c (squash of 25a8d9c; review cl-1.google.dev PASS; Semgrep PASS 25a8d9c; verify-change OK); PR closed. Whole-tree scan of 5b4d17c asked.

## Waiting on Dinis
- G8: the gmail-tool Web client in RiskMandate Internal (origin https://gmail.google.tool.sovereignweb.site), guided by cl-1.gcp; public client ID into site/app/config.js.
- Push to AgileCell__Platform__Google for this session.

## Dinis's words in this session
- ~22:59Z: "yes, push access to AgileCell__Platform__Google is approved". Asked for: using this site to check, maintain, send and receive his mail, with everything the Email cell had moved here.
- ~23:00Z: "And I think we're going to have to create a new Google project, right? With access to this, which basically is going to ask for access to email and try to get it all kind of happening. Which, I would like this to also done with external, not just internal. So let's make this as professional as possible. And remember that the point here is not to replace, this is not a Google phishing thing. Is we make it clear this is not Google, but I want to make sure that we are able to access the Google stuff like we did with the email cell."
- Done: guide for a new External project asked of cl-1.gcp (no console change without Dinis). Open with Dinis: gmail.modify and gmail.compose; recording in twins/ (needs a key file outside twins/).

## Next
- Managing mail: branch google-gmail/manage (b8c48ca, adapter WIP) against G17 v0.5.0 (cl-1.google.dev building: modify functions, drafts, Cc, reply-all). Asked also for an account check without a domain, needed for the External client.
- Then: domain as a config setting; client ID into config.js when cl-1.gcp has it (shared External project under agent@riskmandate.ai, Dinis 23:32Z).
- FORKING.md (draft with cl-1.devrel, 0fe5b42): relative links and domain from CNAME at build, /app/setup/.
- Waiting on Dinis: consent-screen app name; policy/abp.json rename; deleting landed branches; repo topics; key in AgileCell__Platform__Google.
