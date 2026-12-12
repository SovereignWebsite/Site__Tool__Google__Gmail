# Mailbox work and Email cell parity

This is the product page for the standalone [Gmail tool](https://gmail.google.tool.sovereignweb.site/). The working branch is `cg-1-google-conductor/gmail-workspace`. The [decision log](https://github.com/SovereignWebsite/AgileCell__Platform__Google/blob/cg-1-google-conductor/twin-log/twins/cg-1.google.conductor/log.md) records the request in CG-20261212-14 and CG-20261212-15.

## Shared work

- This branch owns the mailbox at `/app/mailbox/`, its adapter, synthetic examples and tests. Keep the existing designs and Connect page available. Check both dev and the branch before publishing each change.
- [G8](https://github.com/SovereignWebsite/AgileCell__Platform__Google/blob/dev/docs/briefs/G8-G9-gmail-calendar-clients.md) covers the RiskMandate Internal client. The Email cell keeps its own client. The Health Check uses a different project.
- [G26 and G28](https://github.com/SovereignWebsite/AgileCell__Platform__Google/blob/dev/backlog.json) cover the shared Gmail API, then message text and conversations. Keep that work in G17. Consume its reviewed releases and keep UI work independent of the migration.
- Compare against the [Email cell browser](https://github.com/AgenticCells/AgenticCells__Cell__Email/blob/92bb7dee48bd3458a62e27687b241b6f9d895a99/src/app/mail.js). The first live proof needs two controlled mailboxes. Send a fictional message, receive it at the second address, reply, then find the response at the first.

## Current coverage

Open /app/mailbox/ and choose **Open sample inbox**. Find *Saturday seed swap*, open it and choose **Show conversation**. Reply to the selected message and review the address, subject and text. Simulate sending and check Sent. Try `from:maya`, switch labels and use Next and Previous. Sign out to clear the simulation.

The mailbox also shows Starred, Unread, All mail and user labels. Forwarding copies the displayed text only. New mail, Reply and Forward have one recipient; Reply all goes to the sender and Cc's everyone else on the message, without you, once each, at most 50 people in all, and the review screen lists every address before you confirm. Every message has a subject of up to 240 UTF-8 bytes and a plain-text body of up to 24,000 bytes. Keyboard shortcuts are opt-in.

Managing mail (G17 v0.5.0, `gmail.modify`): on an open message, Mark read or unread, Star or Unstar, Archive and Move to Bin, with Undo for the last archive or Bin. The first change shows a warning that this permission also lets the page read the whole mailbox and send; modify is asked for only from that warning's button. Changes apply only to a message opened in the current sign-in and only to Gmail's own labels or a user label id. The sample inbox simulates all of this, and Reply all on *Saturday seed swap* shows a Cc.

## Live integration

The adapter consumes the G28 site's existing session, its Gmail client and its text decoder. The UI makes no direct Gmail requests. For deployment, use the site's own approved public `clientId` in `site/app/config.js`. An optional `clients` array holds additional approved entries with `label` and `clientId` for this same origin. Leave it empty until the IDs exist. Never add a client secret.

Choose a client before signing in. Sign in, allow headers and list mail. Only opening a message or searching can request read access, which covers the entire mailbox. Only the warning shown before the first change can request `gmail.modify`. Review an outgoing message, allow sending, then confirm. No automatic retry occurs after an uncertain send. Check Sent first. Test refusal, switching accounts during consent and sign-out before using the two-account proof above.

Run `node --test tests/*.test.mjs` offline. The tests use synthetic accounts, mock grants and Google responses and verify the vendored G17 release.

## Follow-up

Remaining differences include grouped conversation lists, attachments, a Cc field on new mail and Reply, Spam, a Bin folder view, adding or removing user labels, whole-conversation changes and server drafts. Keep HTML mail as inert text. There is no permanent delete: Gmail empties the Bin after 30 days. G17 v0.5.0 is not yet attested by Semgrep, and managing mail has run against a fake Gmail only. The Email cell gateway, vault and outbox are separate systems.
