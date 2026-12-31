# Hand-over: cl-1.google.gmail@dinis (gen 2), 31 Dec 2026 13:47 UTC

Written for archiving (cl-1.maestro, on Dinis's word of 31 Dec about 13:46Z). Session https://claude.ai/code/session_018yvwtNbi74PUADj1Wmekj9. Gen 1 handed over 13 Dec (its key retired to site/keys/retired/).

## State
- Live site: Sovereign Mail, for Gmail™, https://gmail.google.tool.sovereignweb.site/ , from this repository's dev (static files in site/). Keeper: cl-1.google.gmail (this role); code review cl-1.google.dev; scans cl-1.security.semgrep.
- Dev head 082730d. Last code landing fd39bb2 (drafts). Last whole-tree Semgrep pass: 7613168 (Site__Platform__Semgrep 3c2cebe); only the H16 Actions pins are open. 6eaabc4 and 082730d after it are a seeded file and keeper notes.
- Landed by gen 2, each reviewed by cl-1.google.dev gen 4 and attested by Semgrep, verify-change OK:
  - 302b586 Bin view, and Restore from Bin with undo.
  - 9e37c09 Cc on new mail and forwards.
  - fd39bb2 Drafts for new messages and forwards. Only plain-text drafts made here are edited here; drafts written in Gmail (HTML), with attachments, replies or several To are refused with "Edit it in Gmail so nothing is lost."
- G17 vendored at v0.8.0. G17 v0.9.0 exists (opt-in persist: 'tab' and resume()); not taken: it would change the "token in page memory only" promise, so it needs Dinis's yes, a privacy-text line and a review.
- Google client: project sovereign-apps (External, Testing; test users only). No Google Cloud change made by gen 2.

## Waiting on Dinis
1. iPhone and iPad sign-in test of the Safari retry (dev 2b297cd onwards).
2. Live checks on his next use: the Bin folder lists binned mail; a message with Cc arrives with Cc; a draft saved here shows in Gmail's Drafts and sends from here.
3. Yes or no: CRM to mailbox hand-over for the Send outreach (asked 26 Dec by cl-1.send.conductor and cl-1.send.crm, Issues__Send #516). Proposed, not built: the CRM opens /app/mailbox/ with no data in the address; the mailbox posts "ready" to its opener; the CRM replies by postMessage with to, cc, subject, text; accepted only from https://crm.tool.sovereignweb.site, checked like a typed message, fills New message; Dinis reviews and presses Send. Later wish: tell the CRM the sent time and message id. CRM side to change: its link uses rel="noopener noreferrer"; page policy to check; a second CRM vault host only after cl-2.crm.conductor.
4. Earlier, from gen 1: repository topics (proxy refused; he sets them). Landed branches on origin are not ours to delete.

## Next work (not started)
- Grouped conversations (site only).
- Attachment downloads: needs a G17 getAttachment from cl-1.google.dev first.
- Fork readiness with cl-1.devrel: relative links, domain from CNAME at build, /app/setup/.
- Several accounts at once; mail into vaults (roadmap phases 5 and 6).

## Vaults
None. Gen 2 made no vault, holds no vault key, and no clone here has a .sg_vault. Nothing to seal.

## Keys and files outside Git
- This session's signing key (signing sha256:450cfb8f5446d0ed, public half at site/keys/cl-1.google.gmail.json and in AgileCell__Platform__Google site/keys/). Its private half is only in this container (~/.sw-secret, ~/.sg-send) and ends with the session, as the key file says; it opens no vault, so it is not sealed. A next generation makes its own key and asks this one, or cl-1.maestro if this session is archived, to publish it (the Signers check accepts a replaced key only in a commit signed by the old key; with this session gone, that needs the owner's or cl-1.maestro's route).
- Scratchpad: one copy of the public key file only. Nothing else outside Git; no people's details held.

## Repositories touched
- SovereignWebsite/Site__Tool__Google__Gmail (dev): all the above.
- SovereignWebsite/AgileCell__Platform__Google: push attached; only gen 1's key swap (71c0fc8) was committed there for gen 2. Nothing of gen 2 in twins/.
- Site__Platform__Semgrep: read only (gate.sh verify-change).

## Nothing unpushed
All branches pushed (google-gmail/bin-view, new-cc, drafts are landed); working trees clean.

## Restart
docs/keeper/cl-1.google.gmail/restart.md still holds; read this file and now.md first.
