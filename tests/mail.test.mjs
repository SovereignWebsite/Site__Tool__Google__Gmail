import test from 'node:test';
import assert from 'node:assert/strict';
import { createMailbox, draftFields, parseCc, replyAllFields, replyFields, validateDraft, MAX_RECIPIENTS } from '../site/app/mailbox/mail.mjs';
import { createGmail } from '../site/app/vendor/g17/v0.8.0/index.mjs';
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

function fake({ remember, storage } = {}) {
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
    ...(storage ? { storage } : {}),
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
  return { mailbox: createMailbox({ clientId: 'test', ...(remember === undefined ? {} : { remember }), env }), calls, asks, revoked, state };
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
  await assert.rejects(mailbox.send({ ...draft, cc: 'other@example.test' }), /Cc addresses/);
  await assert.rejects(mailbox.send({ ...draft, cc: ['Other <other@example.test>'] }), /without a display name/);
  await assert.rejects(mailbox.send({ ...draft, cc: ['a@example.test\r\nBcc: x@example.test'] }), /email address/);
  await mailbox.send(draft);
  await mailbox.reply(original, 'OK');
  await mailbox.send({ ...draft, cc: ['two@example.test', 'ONE@example.test', 'two@example.test', 'three@example.test'] });
  const posts = calls.filter(({ options }) => options.method === 'POST');
  assert.equal(posts.length, 3);
  const [newMail, reply, withCc] = posts.map(({ options }) => JSON.parse(options.body));
  const mime = (record) => Buffer.from(record.raw, 'base64url').toString();
  assert.ok(mime(newMail).startsWith('To: one@example.test\r\nSubject: =?UTF-8?B?Q2Fmw6k=?='));
  assert.doesNotMatch(mime(newMail), /Cc:|Bcc:/i);
  assert.equal(Buffer.from(mime(newMail).split('\r\n\r\n')[1], 'base64').toString(), draft.text);
  assert.equal(reply.threadId, 't123');
  assert.ok(mime(reply).startsWith('To: ' + fields.to + '\r\nSubject: ' + fields.subject + '\r\n'));
  assert.ok(mime(reply).includes('In-Reply-To: <one@example.test>\r\nReferences: <zero@example.test> <one@example.test>'));
  assert.ok(mime(withCc).startsWith('To: one@example.test\r\nCc: two@example.test, three@example.test\r\nSubject: '));
  assert.doesNotMatch(mime(withCc), /Bcc:/i);
  assert.deepEqual(parseCc(' two@example.test, ,three@example.test '), ['two@example.test', 'three@example.test']);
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


test('changes need modify from an explicit grant, a message from this sign-in and an allowed label', async () => {
  const { mailbox, calls, asks } = fake();
  await mailbox.signIn();
  await mailbox.grant('readonly');
  const opened = await mailbox.get('a');
  await assert.rejects(mailbox.setLabels(opened, { remove: ['UNREAD'] }), /Allow mailbox changes/);
  await assert.rejects(mailbox.trash(opened), /Allow mailbox changes/);
  assert.equal(asks.length, 2);
  const before = calls.length;
  await mailbox.grant('modify');
  assert.equal(asks[2].scope, [...SIGN_IN_SCOPES, SCOPES.readonly, SCOPES.modify].join(' '));
  for (const change of [{ add: ['TRASH'] }, { add: ['SENT'] }, { remove: ['CATEGORY_SOCIAL'] }, { add: ['Label_1/../x'] },
    { add: ['STARRED'], remove: ['STARRED'] }, {}, { add: 'STARRED' }, { add: Array(11).fill('Label_1') }]) {
    await assert.rejects(mailbox.setLabels(opened, change), /Not a label change/);
  }
  for (const other of [{ ...opened }, { id: 'a', threadId: 't123', labelIds: [], headers: {} }]) {
    await assert.rejects(mailbox.setLabels(other, { add: ['STARRED'] }), /Reopen/);
    await assert.rejects(mailbox.trash(other), /Reopen/);
  }
  assert.equal(calls.length, before);
  await mailbox.setLabels(opened, { add: ['STARRED', 'Label_7'], remove: ['UNREAD'] });
  await mailbox.trash(opened);
  await mailbox.untrash(opened);
  const posts = calls.slice(before);
  assert.deepEqual(posts.map(({ url, options }) => [options.method, url.pathname.split('/').slice(-2).join('/')]),
    [['POST', 'a/modify'], ['POST', 'a/trash'], ['POST', 'a/untrash']]);
  assert.deepEqual(JSON.parse(posts[0].options.body), { addLabelIds: ['STARRED', 'Label_7'], removeLabelIds: ['UNREAD'] });
  await mailbox.signOut();
  await mailbox.signIn();
  await mailbox.grant('modify');
  await assert.rejects(mailbox.setLabels(opened, { add: ['STARRED'] }), /Reopen/);
  await assert.rejects(mailbox.untrash(opened), /Reopen/);
  assert.equal(calls.length, before + 3);
});

const headersOf = (extra) => ({ threadId: 't', headers: { from: 'Sample <sender@example.test>', subject: 'Plan', 'message-id': '<m@example.test>', ...extra } });
test('reply all lists every address once, without the signed-in one, and refuses more than 50', () => {
  const fields = replyAllFields(headersOf({
    'reply-to': '"Mailbox, Support" <support@example.test>',
    to: 'One@RiskMandate.ai, "Bo, B." <bo@example.test>, support@example.test, <cy@example.test>',
    cc: 'BO@example.test, Dee <dee@example.test>, sender@example.test',
  }), 'one@riskmandate.ai');
  assert.deepEqual(fields, { to: 'support@example.test', subject: 'Re: Plan', cc: ['bo@example.test', 'cy@example.test', 'dee@example.test', 'sender@example.test'] });
  const many = (n) => Array.from({ length: n }, (_, i) => `p${i}@example.test`).join(', ');
  assert.equal(replyAllFields(headersOf({ to: many(MAX_RECIPIENTS - 1) })).cc.length, 49);
  assert.throws(() => replyAllFields(headersOf({ to: many(30), cc: many(50) })), /limited to 50/);
  assert.equal(replyAllFields(headersOf({ to: many(30), cc: many(49) + ', sender@example.test' })).cc.length, 49);
  for (const bad of ['a@example.test\r\nBcc: x@example.test', '<a@example.test', 'A <a@example.test> trailing', 'not an address', 'a@b']) {
    assert.throws(() => replyAllFields(headersOf({ to: bad })), /cannot check/);
  }
  assert.throws(() => replyAllFields(headersOf({ cc: 'x'.repeat(16001) })), /too many/);
});

test('what reply all shows is what G17 replyAll would send to, and what it does send', async () => {
  const examples = [
    { to: 'one@riskmandate.ai, "Bo, B." <bo@example.test>', cc: 'Dee <dee@example.test>, bo@EXAMPLE.test' },
    { 'reply-to': 'support@example.test', to: 'support@example.test, sender@example.test, <cy@example.test>' },
    { to: 'Ann Example <ann@example.test>', cc: '' },
  ];
  for (const extra of examples) {
    const sent = [];
    const g17 = createGmail({ has: () => true, email: () => 'one@riskmandate.ai',
      fetch: async (url, init) => { sent.push(JSON.parse(init.body)); return json({ id: 'x', threadId: 't' }); } });
    await g17.replyAll(headersOf(extra), 'Hi');
    const mime = Buffer.from(sent[0].raw, 'base64url').toString();
    const list = (name) => (new RegExp(`^${name}: (.*)$`, 'm').exec(mime)?.[1] || '').match(/[^\s<>",]+@[^\s<>",]+/g) || [];
    const ours = replyAllFields(headersOf(extra), 'one@riskmandate.ai');
    assert.deepEqual(list('To'), [ours.to]);
    assert.deepEqual(list('Cc').map((a) => a.toLowerCase()), ours.cc.map((a) => a.toLowerCase()));
  }

  const { mailbox, calls, state } = fake();
  await mailbox.signIn();
  await mailbox.grant('readonly');
  const api = state.api;
  state.api = (url) => url.pathname.endsWith('/a') ? json({ ...message('a'), payload: { headers: [...demoHeaders,
    { name: 'To', value: 'one@riskmandate.ai, "Bo, B." <bo@example.test>' }, { name: 'Cc', value: 'Dee <dee@example.test>' }] } }) : api(url);
  const original = await mailbox.get('a');
  const shown = replyAllFields(original, mailbox.email());
  assert.deepEqual(shown.cc, ['bo@example.test', 'dee@example.test']);
  await assert.rejects(mailbox.replyAll(original, 'All', shown.cc), /permission: send/);
  await mailbox.grant('send');
  await assert.rejects(mailbox.replyAll(original, 'All', ['bo@example.test']), /Review the reply again/);
  await assert.rejects(mailbox.replyAll(original, 'All'), /Review the reply again/);
  await mailbox.replyAll(original, 'All', shown.cc);
  const post = calls.at(-1);
  assert.ok(post.url.pathname.endsWith('/messages/send'));
  const body = JSON.parse(post.options.body);
  assert.equal(body.threadId, 't123');
  const mime = Buffer.from(body.raw, 'base64url').toString();
  assert.ok(mime.startsWith('To: support@example.test\r\nCc: bo@example.test, dee@example.test\r\nSubject: Re: Meeting\r\n'));
  assert.ok(mime.includes('In-Reply-To: <one@example.test>'));
  assert.doesNotMatch(mime, /one@riskmandate|Bcc/i);
  await mailbox.signOut();
  await mailbox.signIn();
  await mailbox.grant('send');
  await assert.rejects(mailbox.replyAll(original, 'All', shown.cc), /Reopen/);
});

// Remember (G17 v0.7.0, the owner's decision of 13 Dec): opt-in, keeps the email and permission names, never the token.
function memoryStore() {
  const items = new Map();
  return { items, getItem: (k) => (items.has(k) ? items.get(k) : null), setItem: (k, v) => items.set(k, String(v)), removeItem: (k) => items.delete(k) };
}

test('remember is off by default and keeps nothing', async () => {
  const storage = memoryStore();
  const { mailbox } = fake({ storage });
  await mailbox.signIn();
  await mailbox.grant('metadata');
  await mailbox.grant('readonly');
  assert.equal(storage.items.size, 0);
  assert.equal(mailbox.remembered(), null);
  await mailbox.signOut();
  assert.equal(storage.items.size, 0);
});

test('remember keeps the email and permission names only, restores them at the next sign-in, and Forget or Sign out clear it', async () => {
  const storage = memoryStore();
  const first = fake({ remember: true, storage });
  await first.mailbox.signIn();
  await first.mailbox.grant('metadata');
  await first.mailbox.grant('readonly');
  const kept = first.mailbox.remembered();
  assert.equal(kept.email, 'one@riskmandate.ai');
  for (const scope of [SCOPES.metadata, SCOPES.readonly]) assert.ok(kept.scopes.includes(scope));
  assert.ok(!kept.scopes.includes(SCOPES.modify));
  assert.deepEqual([...storage.items.keys()], ['g17.remember.v1.test']);
  const raw = [...storage.items.values()][0];
  assert.deepEqual(Object.keys(JSON.parse(raw)).sort(), ['email', 'expires', 'scopes']);
  assert.doesNotMatch(raw, /fake\d|token|Bearer/i);

  // A new page: one Sign in asks for everything remembered, with the account as login_hint, and no other prompt.
  const next = fake({ remember: true, storage });
  await next.mailbox.signIn();
  assert.equal(next.asks.length, 1);
  assert.equal(next.asks[0].login_hint, 'one@riskmandate.ai');
  assert.equal(next.asks[0].scope, [...SIGN_IN_SCOPES, SCOPES.metadata, SCOPES.readonly].join(' '));
  assert.ok(next.mailbox.has('metadata') && next.mailbox.has('readonly') && !next.mailbox.has('modify'));
  assert.equal((await next.mailbox.get('a')).text, 'Olá');

  // Forget clears what this browser keeps; the page's sign-in stays.
  next.mailbox.forget();
  assert.equal(storage.items.size, 0);
  assert.equal(next.mailbox.remembered(), null);
  assert.ok(next.mailbox.isSignedIn());

  // Sign out clears it too, even from a mailbox made without remember.
  await first.mailbox.grant('send');
  assert.equal(storage.items.size, 1);
  const plain = fake({ storage });
  assert.equal(plain.mailbox.remembered().email, 'one@riskmandate.ai');
  await first.mailbox.signOut();
  assert.equal(storage.items.size, 0);
  await next.mailbox.grant('send');
  assert.equal(storage.items.size, 1);
  await plain.mailbox.signOut();
  assert.equal(storage.items.size, 0);

  // After Sign out, the next sign-in with remember asks for identity only.
  const later = fake({ remember: true, storage });
  await later.mailbox.signIn();
  assert.equal(later.asks[0].scope, SIGN_IN_SCOPES.join(' '));
  assert.equal(later.asks[0].login_hint, undefined);
});

test('drafts: saved, found and sent as reviewed, only with modify and only in this sign-in', async () => {
  const { mailbox, calls, state } = fake();
  const api = state.api;
  state.api = (url, options) => {
    if (url.pathname.endsWith('/drafts') && options.method === 'POST') return json({ id: 'd1', message: { id: 'm1', threadId: 'm1' } });
    if (url.pathname.endsWith('/drafts/d1') && options.method === 'PUT') return json({ id: 'd1', message: { id: 'm2', threadId: 'm1' } });
    if (url.pathname.endsWith('/drafts/send')) return json({ id: 'm3', threadId: 'm1' });
    if (url.pathname.endsWith('/drafts/d1')) {
      return json({ id: 'd1', message: { id: 'a', payload: { mimeType: 'text/plain', body: { data: encode('Second go') },
        headers: [{ name: 'To', value: 'One <one@example.test>' }, { name: 'Cc', value: 'two@example.test' }, { name: 'Subject', value: 'Plan' }] } } });
    }
    if (url.pathname.endsWith('/drafts')) {
      return url.searchParams.get('pageToken') ? json({ drafts: [{ id: 'd1', message: { id: 'a' } }] })
        : json({ drafts: [{ id: 'd0', message: { id: 'zz' } }], nextPageToken: 'p2' });
    }
    return api(url, options);
  };
  const draft = { to: 'one@example.test', subject: 'Plan', text: 'First go', cc: ['two@example.test'] };
  await mailbox.signIn();
  await mailbox.grant('metadata');
  await assert.rejects(mailbox.saveDraft(draft), /Allow mailbox changes/);
  await mailbox.grant('modify');
  await assert.rejects(mailbox.saveDraft({ ...draft, to: 'Two <two@example.test>' }), /display name/);
  assert.deepEqual(await mailbox.saveDraft(draft), { id: 'd1' });
  assert.deepEqual(await mailbox.saveDraft({ ...draft, text: 'Second go' }, 'd1'), { id: 'd1' });
  const opened = (await mailbox.list()).messages[0];
  assert.deepEqual(await mailbox.findDraft(opened), { id: 'd1', to: 'one@example.test', cc: ['two@example.test'], subject: 'Plan', text: 'Second go' });
  await mailbox.sendDraft('d1', { ...draft, text: 'Final' });
  const writes = calls.filter(({ options }) => options.method === 'POST' || options.method === 'PUT');
  assert.deepEqual(writes.map(({ url, options }) => options.method + ' ' + url.pathname.split('/me/')[1]),
    ['POST drafts', 'PUT drafts/d1', 'PUT drafts/d1', 'POST drafts/send']);
  const raw = (i) => Buffer.from(JSON.parse(writes[i].options.body).message.raw, 'base64url').toString();
  assert.ok(raw(0).startsWith('To: one@example.test\r\nCc: two@example.test\r\nSubject: Plan\r\n'));
  assert.equal(Buffer.from(raw(2).split('\r\n\r\n')[1], 'base64').toString(), 'Final');
  assert.deepEqual(JSON.parse(writes[3].options.body), { id: 'd1' });
  await mailbox.signOut();
  await mailbox.signIn();
  await mailbox.grant('modify');
  await assert.rejects(mailbox.findDraft(opened), /Reopen the message/);
});

test('drafts: only a plain-text draft with one To, no attachment and not a reply is edited here', () => {
  const plain = (data = 'Hi') => ({ mimeType: 'text/plain', body: { data: encode(data) } });
  const headers = { to: 'Bo <bo@example.test>', subject: 'Plan' };
  assert.deepEqual(draftFields({ headers, payload: plain() }), { to: 'bo@example.test', cc: [], subject: 'Plan', text: 'Hi' });
  assert.deepEqual(draftFields({ headers: { ...headers, cc: 'a@example.test, "C, D" <c@example.test>' }, payload: { mimeType: 'multipart/mixed', parts: [plain()] } }).cc,
    ['a@example.test', 'c@example.test']);
  const refused = [
    [{ headers: { ...headers, references: '<x@example.test>' }, payload: plain() }, /is a reply/],
    [{ headers: { ...headers, 'in-reply-to': '<x@example.test>' }, payload: plain() }, /is a reply/],
    [{ headers, payload: { mimeType: 'multipart/alternative', parts: [plain(), { mimeType: 'text/html', body: { data: encode('<b>Hi</b>') } }] } }, /formatting/],
    [{ headers, payload: { mimeType: 'text/html', body: { data: encode('<b>Hi</b>') } } }, /formatting/],
    [{ headers, payload: { mimeType: 'multipart/mixed', parts: [plain(), { mimeType: 'application/pdf', filename: 'a.pdf', body: { attachmentId: 'x' } }] } }, /attachment/],
    [{ headers: { ...headers, to: 'a@example.test, b@example.test' }, payload: plain() }, /more than one To/],
    [{ headers: { ...headers, to: '' }, payload: plain() }, /more than one To/],
    [{ headers: { ...headers, cc: 'not an address' }, payload: plain() }, /cannot check/],
    [{ headers }, /cannot read/],
  ];
  for (const [draft, why] of refused) assert.throws(() => draftFields(draft), (e) => why.test(e.message) && /Edit it in Gmail/.test(e.message));
});
