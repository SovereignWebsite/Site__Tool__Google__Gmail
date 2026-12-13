// gmail-session.mjs: the Gmail tool's sign-in and Gmail calls, on the Google cell's shared library G17
// (vendored v0.8.0 in ./vendor/g17/, byte-identical to Site__Tool__Google__Appdata's release; G28).
// This file only configures G17 for this site; the token handling lives in G17's token.mjs, reviewed and attested:
// - the access token stays in memory only (a reload signs out), and goes only to gmail.googleapis.com over https;
// - one scope per feature, asked for from a user action, with include_granted_scopes off; a token wider or narrower
//   than asked is refused and revoked;
// - the account behind every new token is checked before the token is held, and later grants must be the same account:
//   by default only riskmandate.ai accounts (domain mode); with domain: null in site/app/config.js, any Google account
//   whose email Google has verified (G17 v0.5.0 account: 'verified'), for an External client or a fork;
// - remember (G17 v0.7.0) is off unless the caller passes remember: true (the person ticked Remember). Then this
//   browser keeps the checked account's email and the names of the permissions it granted, never the token, for
//   7 days from the last sign-in or grant; the next Sign in asks for them together. Sign out or forget() clears it.
// Gmail calls go through s.gmail (G17 createGmail), which checks the permission each call needs before any request.
import { createSession as g17Session, createGmail, messageText, GMAIL_SCOPES, GMAIL_HOSTS, SIGN_IN_SCOPES, GoogleApiError, VERSION } from './vendor/g17/v0.8.0/index.mjs';

export const G17_VERSION = VERSION;
export const DOMAIN = 'riskmandate.ai';
export const SCOPES = Object.freeze({ openid: 'openid', email: 'email', profile: 'profile', ...GMAIL_SCOPES });
export const TOKEN_HOSTS = GMAIL_HOSTS;
export { SIGN_IN_SCOPES, messageText };
export const SessionError = GoogleApiError;
// G17's words for an account outside the domain (token.mjs, v0.2.0 and later).
export const NOT_THIS_DOMAIN = `This tool works only with ${DOMAIN} accounts. Your account was not let in; nothing was shared.`;
const NO_CLIENT = 'No Google client yet: this site runs in demo mode until the RiskMandate client is made.';

export const REMEMBER_DAYS = 7;

/** createSession({ clientId, domain, remember, env }) -> G17 session for this site, plus .gmail (G17 createGmail on it). */
export function createSession({ clientId = '', domain = DOMAIN, remember = false, env = {} } = {}) {
  // undefined keeps the default domain; only an explicit null opens sign-in to any verified Google account.
  const who = domain === null ? { account: 'verified' } : { domain: domain === undefined ? DOMAIN : domain };
  const keep = remember === true ? { remember: { days: REMEMBER_DAYS } } : {};
  const s = g17Session({ clientId, scopes: GMAIL_SCOPES, hosts: [...GMAIL_HOSTS], ...who, ...keep, env });
  if (!clientId) {
    const refuse = () => Promise.reject(new GoogleApiError(0, NO_CLIENT));
    return { ...s, signIn: refuse, grant: refuse, gmail: createGmail(s) };
  }
  return { ...s, gmail: createGmail(s) };
}
