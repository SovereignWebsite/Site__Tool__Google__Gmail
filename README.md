# Site__Tool__Google__Gmail

**Sovereign Mail, for Gmail™: your own mail, in your browser, on a site you can run yourself.** https://gmail.google.tool.sovereignweb.site

A Sovereign Website tool: read, search, reply to and send your Gmail through a static web page that you can fork and host under your own address, with your own Google client. No server, no cookies, no tracking; your sign-in token stays in the page's memory and goes only to Google; mail is shown as plain text, never as HTML. Gmail™ is a trademark of Google LLC. Sovereign Mail is not affiliated with or endorsed by Google.

- **Use it:** open [the mailbox](https://gmail.google.tool.sovereignweb.site/app/mailbox/) and try the sample inbox (no sign-in); real mail needs the site's own Google client, which is on its way. Coverage and the two-account test: [docs/mailbox.md](docs/mailbox.md). Offline checks: `node --test tests/*.test.mjs`.
- **Run your own copy:** [FORKING.md](FORKING.md).
- **Where it is going:** [docs/roadmap.md](docs/roadmap.md): managing mail, several accounts at once, mail saved to your own vault.
- **How it is built:** the Google cell's shared library G17 (vendored in `site/app/vendor/g17/`), checked by `tools/check.sh`; every change reviewed and scanned before it lands on `dev`.
- **Licence:** code Apache-2.0 ([LICENSE](LICENSE)); all content we create is CC BY 4.0 ([LICENSE-CONTENT.md](LICENSE-CONTENT.md)); third-party material keeps its own licence.
