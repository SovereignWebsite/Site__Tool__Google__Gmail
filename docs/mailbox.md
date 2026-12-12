# Mailbox work and Email cell parity

This is the product page for the standalone [Gmail tool](https://gmail.google.tool.sovereignweb.site/). The working branch is `cg-1-google-conductor/gmail-workspace`. The [decision log](https://github.com/SovereignWebsite/AgileCell__Platform__Google/blob/cg-1-google-conductor/twin-log/twins/cg-1.google.conductor/log.md) records the request in CG-20261212-14 and CG-20261212-15.

## Shared work

- This branch owns the mailbox at `/app/mailbox/`, its adapter, synthetic examples and tests. Keep the existing designs and Connect page available. Check both dev and the branch before publishing each change.
- [G8](https://github.com/SovereignWebsite/AgileCell__Platform__Google/blob/dev/docs/briefs/G8-G9-gmail-calendar-clients.md) covers the RiskMandate Internal client. The Email cell keeps its own client. The Health Check uses a different project.
- [G26 and G28](https://github.com/SovereignWebsite/AgileCell__Platform__Google/blob/dev/backlog.json) cover the shared Gmail API, then message text and conversations. Keep that work in G17. Consume its reviewed releases and keep UI work independent of the migration.
- Compare against the [Email cell browser](https://github.com/AgenticCells/AgenticCells__Cell__Email/blob/92bb7dee48bd3458a62e27687b241b6f9d895a99/src/app/mail.js). The first live proof needs two controlled mailboxes. Send a fictional message, receive it at the second address, reply, then find the response at the first.

## First pass

Prioritise inbox, sent mail, stars, user labels, pagination, unread state, search, opening plain text, compose, reply and forward. Show exactly what will be sent and require confirmation. Support a synthetic mailbox without sign-in and a choice of approved client configurations.

## Follow-up

Check whole conversations, attachments, sandboxed HTML, reply all, CC, Spam and Bin against the shared API. Keep changes to stars, labels, read state, archive, delete, undo and server drafts outside this first release. Those need an explicit permissions decision. The Email cell gateway, vault and outbox are separate systems.
