import test from 'node:test';
import assert from 'node:assert/strict';
import { createMailbox, replyFields, validateDraft } from '../site/app/mailbox/mail.mjs';
import { SCOPES, SIGN_IN_SCOPES } from '../site/app/gmail-session.mjs';

const encode = (data) => Buffer.from(data).toString('base64url');
const json = (data, status = 200) => ({ ok: status < 400, status, json: async () => data });
const demoHeaders = [
  { name: 'From', value: 'Sample <sender@example.test>' },
  { name: 'Reply-To', value: '"Mailbox, Support" <support@example.test>' },
  { name: 'Subject', value: 'Meeting' },
  { name: 'Message-ID', value: '<one@example.test>' },
  { name: 'References', value: '<zero@example.test>' },
];
const message = (id, payload = {}) => ({
  id, threadId: 't123', labelIds: ['INBOX'], snippet: 'private text',
  payload: { headers: demoHeaders, ...payload },
});

function fake() {
  const asks = [], calls = [], revoked = [];
  const state = {
    email: 'one@riskmandate.ai', now: 0,
    identity: () => json({ email: state.email, email_verified: true, hd: 'riskmandate.ai' }),
    api: (url) => {
      if (url.pathname.endsWith('/labels')) return json({ labels: [{ id: 'INBOX' }] });
      if (url.pathname.endsWith('/messages')) return json({ messages: [{ id: 'a' }, { id: 'b' }], nextPageToken: 'n+1' });
      if (url.pathname.endsWith('/send')) return json({ id: 'sent', threadId: 't123' });
      return json(message(url.pathname.split('/').pop(), {
        mimeType: 'text/plain', body: { data: encode('Olá') },
      }));
    },
  };
  const env = {
    now: () => state.now,
    gis: {
      initTokenClient(options) {
        asks.push(options);
        const answer = { scope: options.scope, access_token: 'fake' + asks.length, expires_in: 3600 };
        return { requestAccessToken() { queueMicrotask(() => options.callback(answer)); } };
      },
      revoke(value, done) { revoked.push(value); done(); },
    },
    async fetch(href, options) {
      const url = new URL(href);
      assert.equal(options.redirect, 'error');
      assert.equal(options.cache, 'no-store');
      assert.equal(options.credentials, 'omit');
      assert.equal(options.referrerPolicy, 'no-referrer');
      if (url.hostname === 'openidconnect.googleapis.com') return state.identity();
      assert.equal(url.origin, 'https://gmail.googleapis.com');
      calls.push({ url, options });
      return state.api(url, options);
    },
  };
  return { mailbox: createMailbox({ clientId: 'test', env }), calls, asks, revoked, state };
}

test('identity, headers and text require explicit grants, with no automatic upgrade', async () => {
  const { mailbox, calls, asks } = fake();
  await assert.rejects(mailbox.grant('readonly'), /Sign in/);
  await mailbox.signIn();
  assert.equal(asks[0].scope, SIGN_IN_SCOPES.join(' '));
  await assert.rejects(mailbox.grant('compose'), /Unknown Gmail/);
  await assert.rejects(mailbox.labels(), /permission/);
  await assert.rejects(mailbox.list(), /permission/);
  assert.equal(calls.length, 0);
  await mailbox.grant('metadata');
  assert.equal(asks[1].scope, [...SIGN_IN_SCOPES, SCOPES.metadata].join(' '));
  assert.deepEqual(await mailbox.labels(), [{ id: 'INBOX' }]);
  const result = await mailbox.list({ max: 8, page: 'a + b', q: '' });
  assert.equal(result.next, 'n+1');
  assert.deepEqual(result.messages.map((m) => m.id), ['a', 'b']);
  assert.equal(result.messages[0].headers.from, 'Sample <sender@example.test>');
  for (const prop of ['snippet', 'payload', 'text']) assert.equal(prop in result.messages[0], false);
  assert.deepEqual(Object.fromEntries(calls[1].url.searchParams), { maxResults: '8', labelIds: 'INBOX', pageToken: 'a + b' });
  for (const { url } of calls.slice(2)) assert.equal(url.searchParams.get('format'), 'metadata');
  await assert.rejects(mailbox.get('a'), /readonly/);
  await assert.rejects(mailbox.list({ q: 'from:someone' }), /readonly/);
  assert.equal(calls.length, 4);
  assert.equal(asks.length, 2);
  await mailbox.grant('readonly');
  await mailbox.list({ labelIds: [], q: 'from:sender@example.test & a+b' });
  assert.equal(calls[4].url.searchParams.get('q'), 'from:sender@example.test & a+b');
  assert.equal(calls[4].url.searchParams.has('labelIds'), false);
  const full = await mailbox.get('a');
  assert.equal(full.text, 'Olá');
  assert.equal(calls.at(-1).url.searchParams.get('format'), 'full');
  await assert.rejects(mailbox.reply(full, 'Reply'), /permission: send/);
  assert.ok(asks.every((ask) => !ask.include_granted_scopes));
  assert.ok(calls.every(({ options }) => !options.method));
});

test('inline text only, even for nested multipart and untrusted content', async () => {
  const { mailbox, state } = fake();
  await mailbox.signIn();
  await mailbox.grant('readonly');
  const plain = (text) => ({ mimeType: 'text/plain', body: { data: encode(text) } });
  const parts = [
    { ...plain('attachment'), filename: 'file.txt' },
    { ...plain('attachment'), headers: [{ name: 'Content-Disposition', value: 'attachment' }] },
    { mimeType: 'message/rfc822', parts: [plain('nested mail')] },
    { ...plain('bad'), body: { data: '***' } },
  ];
  state.api = () => json(message('a', { mimeType: 'multipart/mixed', parts }));
  assert.equal((await mailbox.get('a')).text, null);
  parts.push({ mimeType: 'multipart/alternative', parts: [plain('<img src="untrusted"> Résumé')] });
  const readable = await mailbox.get('a');
  assert.equal(readable.text, '<img src="untrusted"> Résumé');
  assert.equal('payload' in readable, false);
});

test('a thread requires read access and contains only safe message views in Gmail order', async () => {
  const { mailbox, calls, state } = fake();
  await mailbox.signIn();
  await mailbox.grant('metadata');
  await assert.rejects(mailbox.thread('t123'), /readonly/);
  assert.equal(calls.length, 0);
  await mailbox.grant('readonly');
  const api = state.api;
  state.api = (url) => url.pathname.endsWith('/threads/t123') ? json({
    id: 't123', messages: [
      message('first', { mimeType: 'text/plain', body: { data: encode('One') } }),
      message('second', { mimeType: 'text/html', body: { data: encode('<script>hidden</script><p>Two &amp; three</p><img src="untrusted">') } }),
      message('third', { mimeType: 'text/plain', filename: 'file.txt', body: { data: encode('hidden') } }),
    ],
  }) : api(url);
  const messages = await mailbox.thread('t123');
  assert.equal(calls[0].url.searchParams.get('format'), 'full');
  assert.deepEqual(messages.map((m) => m.id), ['first', 'second', 'third']);
  assert.deepEqual(messages.map((m) => m.text), ['One', 'Two & three', null]);
  assert.ok(messages.every((m) => !('payload' in m) && !('snippet' in m)));
  await mailbox.grant('send');
  await mailbox.reply(messages[1], 'Thank you');
  assert.equal(JSON.parse(calls[1].options.body).threadId, 't123');
});

test('a message removed during pagination is skipped, other failures propagate', async () => {
  const { mailbox, state } = fake();
  await mailbox.signIn();
  await mailbox.grant('metadata');
  const api = state.api;
  state.api = (url) => url.pathname.endsWith('/a') ? json({}, 404) : api(url);
  assert.deepEqual((await mailbox.list()).messages.map((m) => m.id), ['b']);
  state.api = (url) => url.pathname.endsWith('/b') ? json({}, 403) : api(url);
  await assert.rejects(mailbox.list(), { status: 403 });
});

const draft = { to: 'one@example.test', subject: 'Café', text: 'Thanks ☕' };
test('only reviewed, single-address plain text is passed to G17 send or reply', async () => {
  const { mailbox, calls } = fake();
  await mailbox.signIn();
  await mailbox.grant('metadata');
  const original = (await mailbox.list()).messages[0];
  const fields = replyFields(original);
  assert.deepEqual(fields, { to: 'support@example.test', subject: 'Re: Meeting' });
  await assert.rejects(mailbox.send(draft), /permission: send/);
  await mailbox.grant('send');
  await mailbox.send({ ...draft, cc: 'other@example.test' });
  await mailbox.reply(original, 'OK');
  const posts = calls.filter(({ options }) => options.method === 'POST');
  assert.equal(posts.length, 2);
  const [newMail, reply] = posts.map(({ options }) => JSON.parse(options.body));
  const mime = (record) => Buffer.from(record.raw, 'base64url').toString();
  assert.ok(mime(newMail).startsWith('To: one@example.test\r\nSubject: =?UTF-8?B?Q2Fmw6k=?='));
  assert.doesNotMatch(mime(newMail), /Cc:|Bcc:/i);
  assert.equal(Buffer.from(mime(newMail).split('\r\n\r\n')[1], 'base64').toString(), draft.text);
  assert.equal(reply.threadId, 't123');
  assert.ok(mime(reply).startsWith('To: ' + fields.to + '\r\nSubject: ' + fields.subject + '\r\n'));
  assert.ok(mime(reply).includes('In-Reply-To: <one@example.test>\r\nReferences: <zero@example.test> <one@example.test>'));
  await mailbox.signOut();
  await mailbox.signIn();
  await mailbox.grant('send');
  await assert.rejects(mailbox.reply(original, 'No'), /Reopen/);
});

test('ambiguous recipients, injected headers and oversized drafts fail before dispatch', async () => {
  for (const to of ['x@example.test,y@example.test', 'A <x@example.test>', ['x@example.test'], 'x@example.test\nBcc: y@example.test', 'x@example.test\r', 'bad..name@example.test']) {
    assert.throws(() => validateDraft({ ...draft, to }));
  }
  assert.throws(() => replyFields({ threadId: 't', headers: { from: 'A <a@test.t>, B <b@test.t>' } }));
  for (const subject of [' ', 'hello\r\nCc: b@test.t', 'é'.repeat(121)]) assert.throws(() => validateDraft({ ...draft, subject }));
  const { mailbox, calls } = fake();
  await mailbox.signIn();
  await mailbox.grant('send');
  for (const text of ['', '🌍'.repeat(6001)]) await assert.rejects(mailbox.send({ ...draft, text }));
  assert.equal(calls.length, 0);
  const first = mailbox.send(draft);
  await assert.rejects(mailbox.send(draft), /already being sent/);
  await first;
  assert.equal(calls.length, 1);
});

test('a second internal account cannot inherit the first user’s permissions or drafts', async () => {
  const { mailbox, asks, state, revoked } = fake();
  await mailbox.signIn();
  state.email = 'two@riskmandate.ai';
  await assert.rejects(mailbox.grant('send'), /already signed in/);
  assert.equal(mailbox.email(), 'one@riskmandate.ai');
  assert.equal(mailbox.has('send'), false);
  assert.deepEqual(revoked, ['fake2']);
  state.now = 3600001;
  await assert.rejects(mailbox.grant('send'), /Sign in/);
  assert.equal(asks.length, 2);
});

test('sign-out wins while a grant or mailbox read is pending', async () => {
  const { mailbox, state, revoked } = fake();
  await mailbox.signIn();
  const identity = state.identity;
  const held = Promise.withResolvers();
  state.identity = () => held.promise;
  const pending = mailbox.grant('send');
  await Promise.resolve();
  await mailbox.signOut();
  held.resolve(identity());
  await assert.rejects(pending, /ended/);
  assert.equal(mailbox.isSignedIn(), false);
  assert.deepEqual(revoked, ['fake1', 'fake2']);
  state.identity = identity;
  await mailbox.signIn();
  await mailbox.grant('readonly');
  const deferred = Promise.withResolvers();
  state.api = () => deferred.promise;
  const read = mailbox.get('a');
  await mailbox.signOut();
  deferred.resolve(json(message('a')));
  await assert.rejects(read, /Sign in/);
});

test('an old consent response cannot replace a newer mailbox', async () => {
  const { mailbox, state } = fake();
  await mailbox.signIn();
  const identity = state.identity;
  const held = Promise.withResolvers();
  const profile = identity();
  state.identity = () => held.promise;
  const pending = mailbox.grant('send');
  await Promise.resolve();
  await assert.rejects(mailbox.grant('readonly'), /Finish the current sign-in/);
  await mailbox.signOut();
  state.email = 'two@riskmandate.ai';
  state.identity = identity;
  await mailbox.signIn();
  await mailbox.grant('metadata');
  held.resolve(profile);
  await assert.rejects(pending, /ended/);
  assert.equal(mailbox.email(), 'two@riskmandate.ai');
  assert.equal(mailbox.has('send'), false);
  assert.equal(mailbox.has('metadata'), true);
});
