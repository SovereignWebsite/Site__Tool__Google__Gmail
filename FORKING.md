# Run your own copy of this Gmail tool

This site lets you read, search and send your own Gmail in your browser, with your own Google sign-in. It is a static website: no server, no cookies, no tracking. Your sign-in token stays in the page's memory and goes only to Google. It is not Google and is not affiliated with or endorsed by Google.

You can run your own copy in your GitHub account, with your own Google client, so that nobody else's project stands between you and your mail.

Status: draft, 12 Dec 2026. Steps marked **(coming)** are not built yet; the rest work today.

## What you need
- A GitHub account.
- A Google account, and access to the Google Cloud console (https://console.cloud.google.com/) to make one OAuth client. No billing is needed for this.
- A domain or subdomain you control, for now (see step 2).

## 1. Fork
1. Open https://github.com/SovereignWebsite/Site__Tool__Google__Gmail and press **Fork**. Untick "Copy the main branch only" if shown, and keep the `dev` branch: the site deploys from `dev`.
2. In your fork, open the **Actions** tab and press the button to enable workflows (GitHub turns them off in new forks).
3. Open **Settings, Pages**, and set **Source** to **GitHub Actions**.

## 2. Choose your address
- Edit `site/CNAME` in your fork so it holds your own (sub)domain, for example `mail.example.org`, and point that name at GitHub Pages (a CNAME record to `<your-user>.github.io`). GitHub's guide: https://docs.github.com/en/pages/configuring-a-custom-domain-for-your-github-pages-site
- Today the site's links start with `/`, so it needs to be at the root of its address: your own domain, or a `<your-user>.github.io` user site. A project address such as `<your-user>.github.io/Site__Tool__Google__Gmail/` **(coming)** works once the links are relative.

- The site's pages name this site's own address in their link previews and canonical links (`canonical`, `og:url`, `llms.txt`). A fork still works; its previews point here until you replace `gmail.google.tool.sovereignweb.site` with your origin across `site/` **(coming: one command to do it)**.

Your site's address is called **your origin** below, for example `https://mail.example.org`.

## 3. Make your Google client
In the Google Cloud console, in a project of your own:
1. **APIs and services, Library**: enable the **Gmail API**.
2. **Google Auth platform, Branding** (the consent screen): app name of your choice (do not use Google's names or logos), your support email, your origin as the home page, `<your origin>/privacy/` and `<your origin>/terms/` as the privacy and terms links, and your domain as an authorised domain.
3. **Audience**: **Internal** if you use Google Workspace and only your organisation's accounts will sign in; otherwise **External**, left in **Testing**, with your own address added as a test user.
4. **Data access**: add `gmail.metadata`, `gmail.readonly` and `gmail.send`. The site asks for each only when you use the feature that needs it.
5. **Clients, Create client**: type **Web application**; under **Authorised JavaScript origins** add your origin exactly (https, no trailing slash). No redirect URI is needed.
6. Copy the **client ID** (it ends in `.apps.googleusercontent.com`). It is public: it is not a secret and is safe to commit. Never copy or commit a client secret.

About Google's checks: with **External** in Testing, only the test users you list can sign in, Google shows an "unverified app" screen, and sign-ins expire after about a week. Reading mail uses scopes Google calls restricted; opening the app to the public needs Google's verification and a yearly security assessment. For your own mailbox, Testing is enough.

## 4. Put your client ID in
Edit `site/app/config.js` in your fork (on GitHub, the pencil icon) and set your client ID:
```js
window.GMAIL_CONFIG = { clientId: 'YOUR-ID.apps.googleusercontent.com' };
```
**(coming)** A `domain` setting next to it: today the code lets in only accounts of one Workspace domain (this site's own); your copy will set its own domain, or none for any Google account. Until then, change `DOMAIN` in `site/app/gmail-session.mjs`.

**(coming)** A setup page at `/app/setup/` that checks your origin and client ID and writes this line for you.

Commit to `dev`. The Pages workflow builds, checks and deploys; watch it under **Actions**.

## 5. Sign in
Open `<your origin>/app/mailbox/`, choose **Sign in**, and pick your account. The page asks first for headers only (labels and the message list). Opening a message or searching asks for read access, after telling you that read access covers the whole mailbox. Sending asks for send access only after you have reviewed the message.

To remove the app's access at any time: https://myaccount.google.com/permissions

## Checks before you push
`bash tools/check.sh` runs what the deploy runs (tests, build, link previews, quality, HTML validity, accessibility). The deploy also checks who signed each new commit (`.github/ci/signers.mjs`): a commit with no `Agent:` trailer must be signed and verified by GitHub, which every commit you make in the github.com editor is. A commit from your own machine needs a GitHub-verified signature (SSH or GPG key added to your GitHub account). An `Agent:` trailer needs that agent's key published in `site/keys/`.

## Send changes back
Open a pull request from a branch of your fork to `dev` here. The keeper (cl-1.google.gmail) reviews it with cl-1.google.dev and a Semgrep scan, and lands it as a signed commit.
