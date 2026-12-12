// gmail-session.mjs: Google sign-in for the Gmail tool with the Google Identity Services (GIS) token model.
// Built to the Google cell's brief G8/G9 (AgileCell__Platform__Google docs/briefs/G8-G9-gmail-calendar-clients.md),
// on the pattern of the cell library's token.mjs (Site__Tool__Google__Appdata /api/v0/v0.1/v0.1.0/token.mjs).
// - The access token lives in this module's memory only: never storage, a cookie, a URL or a log. A reload signs out.
// - One scope per feature, asked for incrementally from a user action; include_granted_scopes is off.
// - A token with more access than was asked for is refused.
// - The token is sent only to Google's Gmail and identity hosts, over https, with no referrer and no credentials.
// - The client is Internal (RiskMandate project): only riskmandate.ai accounts. Anyone else gets a plain message.

export const DOMAIN = 'riskmandate.ai';
export const SCOPES = Object.freeze({
  openid: 'openid',
  email: 'email',
  profile: 'profile',
  metadata: 'https://www.googleapis.com/auth/gmail.metadata',
  readonly: 'https://www.googleapis.com/auth/gmail.readonly',
  send: 'https://www.googleapis.com/auth/gmail.send',
});
export const SIGN_IN_SCOPES = Object.freeze([SCOPES.openid, SCOPES.email, SCOPES.profile]);
export const TOKEN_HOSTS = Object.freeze(['gmail.googleapis.com', 'openidconnect.googleapis.com']);
export const NOT_THIS_DOMAIN = `This tool works only with ${DOMAIN} Google accounts for now. Your account was not let in; nothing was shared.`;

const ALLOWED = new Set(Object.values(SCOPES));
const ALIASES = { 'https://www.googleapis.com/auth/userinfo.email': SCOPES.email, 'https://www.googleapis.com/auth/userinfo.profile': SCOPES.profile };
const parse = (s) => String(s || '').split(/\s+/).filter(Boolean).map((x) => ALIASES[x] || x);
// Google's codes when an Internal client refuses an outside account (not yet seen live). access_denied is not one of
// them: it also means the person pressed Cancel (cl-1.google.dev GM3).
const OUTSIDE = /org_internal|admin_policy_enforced/i;

export class SessionError extends Error { constructor(status, message) { super(message); this.name = 'SessionError'; this.status = status; } }

export function createSession({ clientId = '', env = {} } = {}) {
  const gis = () => env.gis ?? globalThis.google?.accounts?.oauth2;
  const doFetch = env.fetch ?? ((...a) => globalThis.fetch(...a));
  const now = env.now ?? (() => Date.now());
  let token = null; // { value, expires, scopes:Set, email }
  let wanted = new Set();
  let generation = 0;

  function sendWith(t, url, init = {}) {
    const u = new URL(url);
    if (u.protocol !== 'https:' || !TOKEN_HOSTS.includes(u.host)) throw new SessionError(0, `refused: the token is never sent to ${u.origin}`);
    if (!t || t.expires <= now()) throw new SessionError(401, 'not signed in, or the sign-in has ended (they last an hour)');
    const headers = new Headers(init.headers || {}); headers.set('Authorization', `Bearer ${t.value}`);
    return doFetch(u.href, { ...init, headers, redirect: 'error', referrerPolicy: 'no-referrer', credentials: 'omit', cache: 'no-store' });
  }
  const send = async (url, init) => sendWith(token, url, init);
  // A token this module will not keep is revoked at Google, not just dropped (GM2).
  const revoke = (v) => { const g = gis(); return v && g?.revoke ? new Promise((ok) => g.revoke(v, () => ok())) : Promise.resolve(); };
  // Revoking removes the app's whole grant for that account, so a session held for the same account ends too:
  // forget it, so the page shows signed out (cl-1.google.dev note on d2d0587). A wrong account's token is revoked
  // with revoke() alone and the held session stays.
  const dropSameAccount = async (v) => { token = null; wanted = new Set(); await revoke(v); };

  function request(scopes) {
    if (!clientId) return Promise.reject(new SessionError(0, 'No Google client yet: this site runs in demo mode until the RiskMandate client is made.'));
    const g = gis();
    if (!g) return Promise.reject(new SessionError(0, 'Google sign-in did not load.'));
    for (const s of scopes) if (!ALLOWED.has(s)) return Promise.reject(new SessionError(0, `scope not allowed: ${s}`));
    const asked = [...new Set(scopes)];
    const attempt = ++generation;
    const account = token?.email;
    return new Promise((resolve, reject) => {
      const stale = async (v) => { await revoke(v); reject(new SessionError(401, 'This sign-in has ended.')); };
      const client = g.initTokenClient({
        client_id: clientId, scope: asked.join(' '), include_granted_scopes: false, hd: DOMAIN,
        ...(account ? { login_hint: account } : {}),
        callback: async (r) => {
          if (attempt !== generation) return stale(r?.access_token);
          if (!r || r.error) return reject(new SessionError(401, OUTSIDE.test(`${r?.error} ${r?.error_description || ''}`) ? NOT_THIS_DOMAIN : r?.error === 'access_denied' ? 'Sign-in was cancelled, or Google refused it.' : `Sign-in refused: ${r?.error || 'no answer'}`));
          if (!r.access_token || !Number.isFinite(Number(r.expires_in)) || Number(r.expires_in) <= 0) return stale(r.access_token);
          const granted = parse(r.scope);
          const extra = granted.filter((s) => !asked.includes(s));
          if (extra.length) { await dropSameAccount(r.access_token); return reject(new SessionError(403, `Refused: Google returned more access than was asked (${extra.join(' ')}).`)); }
          const missing = asked.filter((s) => !granted.includes(s));
          if (missing.length) { await dropSameAccount(r.access_token); return reject(new SessionError(403, `Not granted: ${missing.join(' ')}`)); }
          // The new token is checked on its own and only then replaces the one held (GM1).
          const held = { value: r.access_token, expires: now() + (Number(r.expires_in) || 0) * 1000, scopes: new Set(granted), email: '' };
          try {
            const response = await sendWith(held, 'https://openidconnect.googleapis.com/v1/userinfo');
            if (!response.ok) throw new SessionError(response.status, 'Google could not confirm this account.');
            const me = await response.json();
            if (attempt !== generation) return stale(held.value);
            const email = String(me.email || '').toLowerCase();
            const ok = email.endsWith('@' + DOMAIN) && me.email_verified === true && (me.hd === undefined || me.hd === DOMAIN); // GM4
            if (!ok) { await revoke(held.value); return reject(new SessionError(403, NOT_THIS_DOMAIN)); }
            if (account && email !== account) { await revoke(held.value); return reject(new SessionError(403, 'Choose the account already signed in, or sign out before switching.')); }
            held.email = email;
          } catch (e) { await revoke(held.value); return reject(e instanceof SessionError ? e : new SessionError(0, 'Could not check which account signed in.')); }
          token = held;
          wanted = new Set(asked);
          resolve({ email: held.email, scopes: granted });
        },
        error_callback: (e) => reject(new SessionError(401, `Sign-in did not finish (${e?.type || 'unknown'}).`)),
      });
      client.requestAccessToken();
    });
  }

  async function forget() { generation++; const t = token?.value; token = null; wanted = new Set(); await revoke(t); }

  return {
    signIn: () => request(SIGN_IN_SCOPES),
    /** names: 'metadata' | 'readonly' | 'send'. Call from a user action; asks for the union with what is held. */
    grant: (names) => request([...SIGN_IN_SCOPES, ...wanted, ...names.map((n) => SCOPES[n] ?? n)]),
    isSignedIn: () => !!token && token.expires > now(),
    has: (name) => !!token && token.expires > now() && token.scopes.has(SCOPES[name] ?? name),
    email: () => token?.email || '',
    fetch: send,
    signOut: forget,
  };
}
