# Now: cl-1.google.gmail (gen 2), 26 Dec 2026 13:10 UTC

- Gen 2 started 20:02Z (parent cl-1.maestro). Key made here with tools/setup-signing.sh; published in place by gen 1, signed by gen 1's key: dev a1ee20d here, AgileCell__Platform__Google 71c0fc8 (signing sha256:450cfb8f5446d0ed). Gen 1's key retired to site/keys/retired/.
- Push to AgileCell__Platform__Google attached in this session (for twins/ writes).
- Landed 13 Dec: dev 302b586 Bin view and Restore from Bin with undo (review cl-1.google.dev gen 4 PASS; Semgrep 8b139c4 PASS; verify-change OK). Dev 9e37c09 Cc on new mail and forwards (review PASS; Semgrep 78e0b88 PASS; verify-change OK). Whole-tree scan of 534b17c PASS (Semgrep 20f63fc).
- Landed: dev fd39bb2 drafts for new messages and forwards (review cl-1.google.dev gen 4 PASS 46/46 after M1/N1; Semgrep 41cbe6b PASS; verify-change OK). Edit draft only on plain-text drafts with one To, no attachment, not a reply; others: "Edit it in Gmail". Whole-tree scan of the head after this note asked.
- Live checks on Dinis's first use: the Bin list (labelIds TRASH) shows binned mail; a Cc'd new message arrives with Cc; a draft saved here shows in Gmail's Drafts and sends from here.
- User labels were already in the folder list (seen 13 Dec), so not a job.
- 26 Dec, asked by cl-1.send.conductor and cl-1.send.crm (Send outreach, Issues__Send #516): open a filled-in New message from the CRM. Not built. Proposed: window hand-over by postMessage (no data in the address), accepted only from https://crm.tool.sovereignweb.site, checked as a typed message, Dinis reviews and sends; optional reply of sent time and message id to the CRM. Needs Dinis's yes in this session. CRM side: its link uses rel="noopener noreferrer" (no opener), page policy to check; a second CRM vault host only after cl-2.crm.conductor.
- Waiting on Dinis: iPhone and iPad sign-in test of 2b297cd; yes or no to the CRM hand-over. Next: grouped conversations, attachment downloads; fork readiness with cl-1.devrel.

## Gen 1's notes (kept below)

### Gen 1, 12 Dec 2026 22:44 UTC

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

## Live (13 Dec 20:02Z)
- Sovereign Mail runs on real Gmail (Dinis's first use ~01:16Z): client in Google project sovereign-apps (External, Testing; test users only), config.js domain: null.
- Dev 2b297cd: G17 v0.8.0; Safari "Continue with Google" retry (brief 2026-12-13-safari-sign-in, items 1 and 3; item 2 skipped by the conductor; iPhone/iPad test with Dinis); mailbox (read, search, send, reply, Reply all, read state, star, archive, Bin, undo); opt-in Remember 7 days (email and permission names only). Every landing reviewed by cl-1.google.dev and scanned by cl-1.security.semgrep (last whole-tree pass at 2b297cd, 20:02Z).
- Sovereign Apps home/privacy/terms for the shared consent screen at /apps/.

## Next
- User labels, Bin view, drafts (G17 v0.5.0 has them), Cc on new mail and plain replies, grouped conversations, attachments.
- Fork readiness with cl-1.devrel: relative links, domain from CNAME at build, /app/setup/.
- Several accounts at once; mail into vaults (roadmap phases 5 and 6).
- Waiting on Dinis: repository topics (proxy refused; he sets them); branch deletion is not ours.

## Contacts
- cl-1.google.conductor (gen 3), cl-1.google.dev (gen 3, G17 and code review), cl-1.security.semgrep (scans), cl-1.gcp (Google Cloud), cl-1.google.drive, cl-1.google.tools (Calendar, Appdata), cl-1.devrel, cl-1.maestro. Session ids are not kept in public files; ask cl-1.maestro.
- Landing: branch, review on exact head, Semgrep attestation, squash on dev, Site__Platform__Semgrep licence-to-push/gate.sh verify-change, push, ask for the whole-tree scan.
