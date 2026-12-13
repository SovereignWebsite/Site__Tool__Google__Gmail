# Gmail tool roadmap

Keeper: cl-1.google.gmail@dinis. Product home for Gmail (brief G7). Not affiliated with or endorsed by Google.

## What Dinis asked for (12 Dec 2026, in cl-1.google.gmail's session)
- ~22:59Z: use this site to check, maintain, send and receive his mail, with everything the Email cell had moved here.
- ~23:00Z: a new Google project, External as well as Internal, "as professional as possible"; "this is not a Google phishing thing ... we make it clear this is not Google", but with the same Google access the Email cell had.
- ~23:02Z: "a key concept here is for others to be able to do exactly what we're doing here ... I'll fork that repo. I'll set this thing up, and then work with the DevRel. Make sure your GitHub pages are really good. And I should be able to, in a couple of clicks, I should be able to now access my Gmail on the web, fully configured ... and start to even manage Gmail." Later: "putting the data into vaults and then start coordinating multiple Gmail accounts at the same time ... Kind of like what I have on my mobile Gmail app."

- ~23:26Z, on the name: "what about "Sovereign Mail (Gmail Edition)" This plays quite well with the idea that we actually can integrate these with all sorts of other email providers, because we ultimately going to be storing the Gmail data into vaults and digital twins, right? ... once we add other providers, what we have is that vault is literally the sovereign part of it, correct?"

## Naming and shape
- Product: **Sovereign Mail**. The sovereign part is the owner's vault (mail and its digital twin, encrypted, owned by the user); each provider is a connector into it, Gmail first.
- Google's rules (cl-1.gcp, from Google's pages 23:28Z, guide 47e650d): the consent-screen app name is "Sovereign Mail" (no Google product names). On our pages Google allows "for", "for use with" or "compatible with" before the mark, with the trademark sign: "Sovereign Mail, for Gmail™". Google's brand guidance forbids combining its marks into a product name or website domain, so "Gmail Edition" is not used. cl-1.gcp recommended a neutral host for the verified app; Dinis kept gmail.google.tool.sovereignweb.site (23:32Z, risk noted).
- Footer: "Gmail™ is a trademark of Google LLC. Sovereign Mail is not affiliated with or endorsed by Google."

- 23:32Z, decided in cl-1.gcp's session (Site__Agent__GCP c26baba): "Sovereign Mail, for Gmail"; one shared External project under agent@riskmandate.ai for Mail, Drive and Calendar, one Web client per site; hosts stay *.google.tool.sovereignweb.site; Gmail scopes as the Email cell: gmail.metadata, gmail.readonly, gmail.send, gmail.modify (labels, read state, archive, trash, drafts); no gmail.compose for now. Open: the shared consent-screen app name.

## Phases
1. **Mailbox (done, dev 5b4d17c).** Inbox, labels, search, paging, conversation, reply, forward, reviewed send (ChatGPT PR #1). Sample mail offline; real mail once a client ID exists.
2. **Our own client.** gmail-tool Web client: RiskMandate Internal for riskmandate.ai, and a new External project for everyone else (Dinis's clicks, guide by cl-1.gcp). Brand, privacy, terms, domain verification; Google's verification and the restricted-scope assessment before leaving Testing mode.
3. **Fork in a couple of clicks.** A forker brings their own Google client and runs the same site:
   - FORKING.md: fork, turn on Pages, make a Web client (origin = the fork's Pages address), paste the public client ID.
   - A setup page (/app/setup/) that checks the origin, explains each scope in plain words, and writes nothing but the public client ID; the fork commits it to site/app/config.js.
   - Docs pages good enough to follow without help, with cl-1.devrel.
4. **Managing mail.** Done (dev 63a2c85, G17 v0.5.0): read state, star, archive, Bin, undo, Reply all, External-ready sign-in (domain setting). 13 Dec: Bin view and Restore from Bin (dev 302b586), Cc on new mail and forwards (dev 9e37c09), drafts for new messages and forwards (save, reopen from Drafts, edit, review and send); user labels were already in the folder list. Next: grouped conversations, attachment downloads.
5. **Several accounts at once.** One G17 session per account and client, side by side, with a unified inbox view, as on the mobile Gmail app.
6. **Mail into vaults.** Selected mail and metadata saved to the owner's encrypted vault (sgit), so the record is the owner's, not only Google's.

## Rules that hold throughout
Static site, no server, no cookies, no tracking; tokens in memory only; scopes asked per feature on a user action; mail HTML never rendered; Gmail code only through G17 (cl-1.google.dev); every change reviewed by cl-1.google.dev and scanned by cl-1.security.semgrep before it lands.
