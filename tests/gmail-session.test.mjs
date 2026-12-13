// Tests for site/app/gmail-session.mjs with a fake Google (no network). Run: node tests/gmail-session.test.mjs
// Brief G8-G9 acceptance 5: refuse a token wider than asked; an outside account gets a plain message, not an error page.
import assert from 'node:assert/strict';
const { createSession, SCOPES, SIGN_IN_SCOPES, NOT_THIS_DOMAIN, TOKEN_HOSTS, G17_VERSION } = await import('../site/app/gmail-session.mjs');
// G28: the session is G17's (vendored v0.8.0), not a copy in this site.
assert.equal(G17_VERSION, 'v0.8.0');
const id = SIGN_IN_SCOPES.join(' ');
function fake({ scope, error, email = 'test.user@riskmandate.ai', verified = true, hd } = {}) {
  const asks = [], calls = [], revoked = [];
  const gis = { initTokenClient(c) { asks.push(c); return { requestAccessToken() { queueMicrotask(() => c.callback(error ? { error } : { access_token: 'TOKEN', expires_in: 3599, scope: scope ?? c.scope })); } }; }, revoke(t, cb) { revoked.push(t); cb(); } };
  const fetch = async (url, init) => { calls.push({ url, init }); if (url.includes('userinfo')) return { ok: true, json: async () => ({ email, email_verified: verified, ...(hd ? { hd } : {}) }) }; return { ok: true, json: async () => ({ messagesTotal: 3, messagesUnread: 1 }) }; };
  return { env: { gis, fetch }, asks, calls, revoked };
}
// no client: plain refusal, no Google call
{ const f = fake(); const s = createSession({ env: f.env }); await assert.rejects(s.signIn(), /demo mode/); assert.equal(f.asks.length, 0); }
// sign in: identity scopes only, no include_granted_scopes, hd hint
{ const f = fake(); const s = createSession({ clientId: 'cid', env: f.env }); const r = await s.signIn();
  assert.equal(r.email, 'test.user@riskmandate.ai'); assert.equal(f.asks[0].scope, id); assert.equal(f.asks[0].include_granted_scopes, false); assert.equal(f.asks[0].hd, 'riskmandate.ai');
  assert.equal(f.calls[0].init.headers.get('Authorization'), 'Bearer TOKEN'); assert.equal(f.calls[0].init.credentials, 'omit'); assert.equal(f.calls[0].init.referrerPolicy, 'no-referrer');
  // incremental: one feature at a time, union with what is held
  await s.grant(['metadata']); assert.equal(f.asks[1].scope, `${id} ${SCOPES.metadata}`); assert.ok(s.has('metadata')); assert.ok(!s.has('send'));
  await s.grant(['send']); assert.equal(f.asks[2].scope, `${id} ${SCOPES.metadata} ${SCOPES.send}`);
  // token only to Google's hosts
  await assert.rejects(s.fetch('https://evil.example/x'), /never sent/); await assert.rejects(s.fetch('http://gmail.googleapis.com/x'), /never sent/);
  // the Gmail API host only; G17 lets the userinfo host carry the token for the account check alone
  assert.deepEqual([...TOKEN_HOSTS], ['gmail.googleapis.com']); await assert.rejects(s.fetch('https://openidconnect.googleapis.com/v1/userinfo'), /never sent/);
  await s.signOut(); assert.equal(s.isSignedIn(), false); assert.deepEqual(f.revoked, ['TOKEN']); }
// a wider token is refused, revoked, and nothing is held (GM2)
{ const f = fake({ scope: `${id} ${SCOPES.readonly}` }); const s = createSession({ clientId: 'cid', env: f.env });
  await assert.rejects(s.signIn(), /more access than was asked/); assert.equal(s.isSignedIn(), false); assert.deepEqual(f.revoked, ['TOKEN']); }
// a narrower token is refused and revoked too
{ const f = fake({ scope: SCOPES.openid }); const s = createSession({ clientId: 'cid', env: f.env }); await assert.rejects(s.signIn(), /not granted/i); assert.deepEqual(f.revoked, ['TOKEN']); }
// an outside account: Google's Internal refusal and our own check both give the plain message
{ const f = fake({ error: 'org_internal' }); const s = createSession({ clientId: 'cid', env: f.env }); await assert.rejects(s.signIn(), (e) => e.message === NOT_THIS_DOMAIN); }
// Cancel is not "wrong account" (GM3)
{ const f = fake({ error: 'access_denied' }); const s = createSession({ clientId: 'cid', env: f.env }); await assert.rejects(s.signIn(), /cancelled/); }
// email_verified must be true, and hd, when given, must match (GM4)
{ const f = fake({ verified: null }); const s = createSession({ clientId: 'cid', env: f.env }); await assert.rejects(s.signIn(), (e) => e.message === NOT_THIS_DOMAIN); }
{ const f = fake({ hd: 'other.example' }); const s = createSession({ clientId: 'cid', env: f.env }); await assert.rejects(s.signIn(), (e) => e.message === NOT_THIS_DOMAIN); }
// a later grant for a wrong account leaves the good token in place, unchanged (GM1)
{ let n = 0; const f = fake(); const base = f.env.fetch; f.env.fetch = async (url, init) => (url.includes('userinfo') && n++ === 1 ? { ok: true, json: async () => ({ email: 'x@other.example', email_verified: true }) } : base(url, init));
  const s = createSession({ clientId: 'cid', env: f.env }); await s.signIn(); await assert.rejects(s.grant(['send']), (e) => e.message === NOT_THIS_DOMAIN);
  assert.equal(s.isSignedIn(), true); assert.equal(s.email(), 'test.user@riskmandate.ai'); assert.ok(!s.has('send')); }
{ const f = fake({ email: 'someone@gmail.com' }); const s = createSession({ clientId: 'cid', env: f.env }); await assert.rejects(s.signIn(), (e) => e.message === NOT_THIS_DOMAIN); assert.equal(s.isSignedIn(), false); assert.deepEqual(f.revoked, ['TOKEN']); }
{ const f = fake({ email: 'x@riskmandate.ai.evil.example' }); const s = createSession({ clientId: 'cid', env: f.env }); await assert.rejects(s.signIn(), (e) => e.message === NOT_THIS_DOMAIN); }
// a scope off the list is refused before Google is asked
{ const f = fake(); const s = createSession({ clientId: 'cid', env: f.env }); await s.signIn(); await assert.rejects(s.grant(['https://mail.google.com/']), /not allowed/); assert.equal(f.asks.length, 1); }
// G28: Gmail calls come from G17's createGmail on the same session, with its permission checks
{ const f = fake(); const s = createSession({ clientId: 'cid', env: f.env }); await s.signIn();
  await assert.rejects(s.gmail.labels(), /needs Gmail permission/); const before = f.calls.length;
  await s.grant(['metadata']); const n = f.calls.length; assert.ok(n > before);
  await assert.rejects(s.gmail.get('m1', { full: true }), /needs Gmail permission: readonly/); assert.equal(f.calls.length, n);
  assert.equal(typeof s.gmail.thread, 'function'); }
// the module builds no token client of its own
{ const src = (await import('node:fs')).readFileSync(new URL('../site/app/gmail-session.mjs', import.meta.url), 'utf8');
  for (const w of ['initTokenClient', 'Authorization', 'fetch(']) assert.ok(!src.includes(w), `gmail-session.mjs has ${w}: the session must be G17's`); }
// brief G8 AC-R2: before the readonly grant the page says it lets the page read the whole mailbox
{ const html = (await import('node:fs')).readFileSync(new URL('../site/app/connect/index.html', import.meta.url), 'utf8');
  const at = html.indexOf('id="g-readonly"'); assert.ok(at > 0); assert.match(html.slice(Math.max(0, at - 600), at + 400), /whole mailbox/); }
// memory only: the module never touches storage
{ const src = (await import('node:fs')).readFileSync(new URL('../site/app/gmail-session.mjs', import.meta.url), 'utf8');
  for (const w of ['localStorage', 'sessionStorage', 'indexedDB', 'document.cookie', 'console.']) assert.ok(!src.includes(w), `gmail-session.mjs mentions ${w}`); }
// a refused token on a later grant ends the held session too, so the page shows signed out
{ const f = fake(); const s = createSession({ clientId: 'cid', env: f.env }); await s.signIn();
  f.env.gis.initTokenClient = (c) => ({ requestAccessToken() { queueMicrotask(() => c.callback({ access_token: 'T2', expires_in: 3599, scope: `${c.scope} ${SCOPES.readonly}` })); } });
  await assert.rejects(s.grant(['metadata']), /more access/); assert.equal(s.isSignedIn(), false); assert.deepEqual(f.revoked, ['T2']); }
// domain setting (config.js): undefined keeps riskmandate.ai; null admits any verified Google account, with no hd hint
{ const f = fake({ email: 'someone@gmail.com' }); const s = createSession({ clientId: 'cid', domain: undefined, env: f.env }); await assert.rejects(s.signIn(), (e) => e.message === NOT_THIS_DOMAIN); assert.equal(f.asks[0].hd, 'riskmandate.ai'); }
{ const f = fake({ email: 'someone@gmail.com' }); const s = createSession({ clientId: 'cid', domain: null, env: f.env }); const r = await s.signIn();
  assert.equal(r.email, 'someone@gmail.com'); assert.equal(s.email(), 'someone@gmail.com'); assert.equal(f.asks[0].hd, undefined); assert.ok(f.calls.some((c) => c.url.includes('userinfo'))); }
{ const f = fake({ email: 'someone@gmail.com', verified: false }); const s = createSession({ clientId: 'cid', domain: null, env: f.env }); await assert.rejects(s.signIn()); assert.equal(s.isSignedIn(), false); assert.deepEqual(f.revoked, ['TOKEN']); }
{ const who = { email: 'someone@gmail.com' }, revoked = [];
  const gis = { initTokenClient(c) { return { requestAccessToken() { queueMicrotask(() => c.callback({ access_token: 'T' + revoked.length + who.email, expires_in: 3599, scope: c.scope })); } }; }, revoke(t, cb) { revoked.push(t); cb(); } };
  const fetch = async (url) => ({ ok: true, json: async () => (url.includes('userinfo') ? { email: who.email, email_verified: true } : {}) });
  const s = createSession({ clientId: 'cid', domain: null, env: { gis, fetch } }); await s.signIn();
  who.email = 'other@gmail.com';
  await assert.rejects(s.grant(['metadata']), /Sign out first/); assert.equal(s.email(), 'someone@gmail.com'); assert.equal(revoked.length, 1); assert.ok(!s.has('metadata')); }
console.log('gmail session tests passed');
