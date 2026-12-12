# Run your own copy of this Gmail tool

This site lets you read, search and send your own Gmail in your browser, with your own Google sign-in. It is a static website: no server, no cookies, no tracking. Your sign-in token stays in the page's memory and goes only to Google. It is not Google and is not affiliated with or endorsed by Google.

You can run your own copy in your GitHub account, with your own Google client, so that nobody else's project stands between you and your mail.

Status: draft, 12 Dec 2026. Steps marked **(coming)** are not built yet; the rest work today.

## What you need
- A GitHub account.
- A Google account, and access to the Google Cloud console (https://console.cloud.google.com/) to make one OAuth client. No billing is needed for this.
- A domain or subdomain you control, for now (see step 2).

## 1. Fork
1. Open https://github.com/SovereignWebsite/Site__Tool__Google__Gmail and press **Fork**. The default branch here is `dev`, and the site deploys from `dev`, so copying only the default branch is enough.
2. In your fork, open the **Actions** tab and enable workflows: GitHub turns them off in a new fork until you do, and without them nothing deploys.
3. Open **Settings, Pages**, and set **Source** to **GitHub Actions**.

## 2. Choose your address
- Point your own (sub)domain, for example `mail.example.org`, at GitHub Pages (a CNAME record to `<your-user>.github.io`), and enter it under **Settings, Pages, Custom domain**. GitHub's guide: https://docs.github.com/en/pages/configuring-a-custom-domain-for-your-github-pages-site
- Put this site's domain out and yours in, everywhere under `site/` (`site/CNAME` and the absolute links in the pages: canonical, link previews, llms.txt). From a clone of your fork:
  ```bash
  grep -rlF gmail.google.tool.sovereignweb.site site | xargs sed -i 's#gmail\.google\.tool\.sovereignweb\.site#mail.example.org#g'
  ```
  (on macOS, `sed -i ''`). Skip this and the deploy stops at its link-preview check: every page's preview image would still name this site. **(coming)** relative links and a domain taken from `site/CNAME` remove this step.
- Today the site's links start with `/`, so it needs to be at the root of its address: your own domain, or a `<your-user>.github.io` user site. A project address such as `<your-user>.github.io/Site__Tool__Google__Gmail/` **(coming)** works once the links are relative.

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
window.GMAIL_CONFIG = { clientId: 'YOUR-ID.apps.googleusercontent.com', domain: null };
```
Set `domain` on the same line: `null` lets in any Google account whose email Google has verified (personal Gmail, or an External client); a domain such as `'example.org'` lets in only that Google Workspace domain. Left out, it keeps this site's own domain.
Either way the page checks the account behind every new permission and refuses a different account until you sign out.

**(coming)** A setup page at `/app/setup/` that checks your origin and client ID and writes this line for you.

Commit to `dev`. The Pages workflow builds, checks and deploys; watch it under **Actions**.

## 5. Sign in
Open `<your origin>/app/mailbox/`, choose **Sign in**, and pick your account. The page asks first for headers only (labels and the message list). Opening a message or searching asks for read access, after telling you that read access covers the whole mailbox. Sending asks for send access only after you have reviewed the message.

To remove the app's access at any time: https://myaccount.google.com/permissions

## Checks before you push
`bash tools/check.sh` runs what the deploy runs (tests, build, link previews, quality, HTML validity, accessibility). The deploy also checks who signed each new commit (`.github/ci/signers.mjs`): a commit with no `Agent:` trailer must be signed and verified by GitHub, which every commit you make in the github.com editor is. A commit from your own machine passes when GitHub shows it as Verified (add your signing key under your GitHub **Settings, SSH and GPG keys**). An `Agent:` trailer needs that agent's key published in `site/keys/`.

## Send changes back
Open a pull request from a branch of your fork to `dev` here. The keeper (cl-1.google.gmail) reviews it with cl-1.google.dev and a Semgrep scan, and lands it as a signed commit.
