// Run with node --test tests/sample.test.mjs
import assert from 'node:assert/strict';
import test from 'node:test';
import { createSample } from '../site/app/mailbox/sample.mjs';

const draft = { to: 'maya@garden.example.org', subject: 'Seeds', text: 'I can bring the envelopes.' };
const inbox = { labelIds: ['INBOX'] };

test('identity, headers, reading and sending use separate grants', async () => {
  const sample = createSample();
  assert.equal(sample.isSignedIn(), false);
  await assert.rejects(sample.grant('send'), /first/);
  const { email } = await sample.signIn();
  assert.equal(email, sample.email());
  await assert.rejects(sample.grant('compose'), /Unknown/);
  await assert.rejects(sample.labels(), /metadata/);
  await assert.rejects(sample.list(), /metadata/);
  await sample.grant('metadata');
  const { messages: [header] } = await sample.list(inbox);
  assert.ok(header.headers['message-id']);
  assert.ok(!('text' in header) && !('snippet' in header));
  await assert.rejects(sample.get(header.id), /readonly/);
  await assert.rejects(sample.list({ q: 'seeds' }), /readonly/);
  await sample.grant('readonly');
  assert.match((await sample.get(header.id)).text, /envelopes/);
  await assert.rejects(sample.send(draft), /send/);
  await assert.rejects(sample.reply(header, draft.text), /send/);
  await assert.rejects(sample.get('missing'), /not found/);
});

test('labels, paging and the search subset operate on the same sample', async () => {
  const sample = createSample();
  await sample.signIn();
  await sample.grant('readonly');
  const labels = await sample.labels();
  assert.ok(labels.some((l) => l.type === 'user'));
  for (const label of labels) {
    const { messages } = await sample.list({ labelIds: [label.id] });
    assert.ok(messages.length && messages.every((m) => m.labelIds.includes(label.id)));
  }
  const all = await sample.list(inbox);
  const first = await sample.list({ ...inbox, max: 10 });
  const second = await sample.list({ ...inbox, max: 10, page: first.next });
  assert.equal(first.messages.length, 10);
  assert.ok(second.messages.length);
  assert.equal(second.next, null);
  assert.deepEqual([...first.messages, ...second.messages], all.messages);
  await assert.rejects(sample.list({ page: 'missing' }), /first page/);
  await assert.rejects(sample.list({ max: 0 }), /Page size/);
  const match = await sample.list({ ...inbox, q: 'from:MAYA subject:"seed swap" is:unread envelopes' });
  assert.deepEqual(match.messages, [first.messages[0]]);
  assert.deepEqual((await sample.list({ q: 'subject:envelopes' })).messages, []);
});

test('simulated sends, replies and self delivery stay inside one session', async (t) => {
  const fetch = t.mock.method(globalThis, 'fetch', () => assert.fail('Sample tried to use the network'));
  const sample = createSample();
  await sample.signIn();
  await sample.grant('readonly');
  await sample.grant('send');
  const { messages: [original] } = await sample.list(inbox);
  const sent = await sample.send(draft);
  const reply = await sample.reply(original, draft.text);
  assert.notEqual(sent.threadId, original.threadId);
  assert.equal(reply.threadId, original.threadId);
  const message = await sample.get(reply.id);
  assert.equal(message.headers.to, draft.to);
  assert.equal(message.headers.subject, 'Re: Saturday seed swap');
  assert.equal(message.headers['in-reply-to'], original.headers['message-id']);
  assert.equal(message.text, draft.text);
  const { messages } = await sample.list({ labelIds: ['SENT'] });
  assert.deepEqual(messages.slice(0, 2).map((m) => m.id), [reply.id, sent.id]);
  const self = await sample.send({ ...draft, to: sample.email() });
  assert.equal((await sample.list(inbox)).messages[0].id, self.id);
  await assert.rejects(sample.send({ ...draft, to: 'invalid' }));
  await assert.rejects(sample.reply({ ...original }, draft.text), /this sample/);
  await sample.signOut();
  assert.equal(sample.email(), '');
  assert.equal(sample.has('send'), false);
  await assert.rejects(sample.get(sent.id), /first/);
  await sample.signIn();
  await sample.grant('readonly');
  await sample.grant('send');
  await assert.rejects(sample.get(sent.id), /not found/);
  await assert.rejects(sample.reply(original, draft.text), /this sample/);
  assert.equal(fetch.mock.callCount(), 0);
});

test('conversation requires read access and adds only replies from the same thread in order', async () => {
  const sample = createSample();
  await sample.signIn();
  await sample.grant('metadata');
  const { messages: [header] } = await sample.list(inbox);
  await assert.rejects(sample.thread(header.threadId), /readonly/);
  await sample.grant('readonly');
  await assert.rejects(sample.thread('missing'), /not found/);
  const messages = await sample.thread(header.threadId);
  assert.equal(messages.length, 2);
  assert.equal(messages[0].headers.from, sample.email());
  assert.equal(messages[1].id, header.id);
  assert.match(messages[1].text, /envelopes/);
  await sample.grant('send');
  await sample.send(draft);
  const first = await sample.reply(messages[1], 'First response');
  const second = await sample.reply(messages[1], 'Second response');
  const later = await sample.thread(header.threadId);
  assert.deepEqual(later.map((m) => m.id), [messages[0].id, header.id, first.id, second.id]);
  assert.equal(later.at(-1).text, 'Second response');
  await sample.signOut();
  await assert.rejects(sample.thread(header.threadId), /first/);
});

test('simulated changes need modify, stay on this page and can be undone', async (t) => {
  const fetch = t.mock.method(globalThis, 'fetch', () => assert.fail('Sample tried to use the network'));
  const sample = createSample();
  await sample.signIn();
  await sample.grant('readonly');
  const { messages: [header] } = await sample.list(inbox);
  const opened = await sample.get(header.id);
  await assert.rejects(sample.setLabels(opened, { remove: ['UNREAD'] }), /modify/);
  await assert.rejects(sample.trash(opened), /modify/);
  await sample.grant('modify');
  await assert.rejects(sample.setLabels(opened, { add: ['TRASH'] }), /Not a label change/);
  await assert.rejects(sample.setLabels({ ...opened }, { add: ['STARRED'] }), /this sample/);
  await sample.setLabels(opened, { remove: ['UNREAD', 'STARRED'] });
  assert.deepEqual((await sample.get(header.id)).labelIds, ['INBOX', 'Label_2']);
  await sample.setLabels(opened, { remove: ['INBOX'] });
  assert.ok(!(await sample.list(inbox)).messages.some((m) => m.id === header.id));
  await sample.setLabels(opened, { add: ['INBOX'] });
  assert.equal((await sample.list(inbox)).messages[0].id, header.id);
  await sample.trash(opened);
  assert.ok(!(await sample.list({ labelIds: [] })).messages.some((m) => m.id === header.id));
  assert.equal((await sample.list({ labelIds: ['TRASH'] })).messages[0].id, header.id);
  await sample.untrash(opened);
  assert.equal((await sample.list(inbox)).messages[0].id, header.id);
  await sample.signOut();
  await sample.signIn();
  await sample.grant('modify');
  await assert.rejects(sample.trash(opened), /this sample/);
  assert.equal(fetch.mock.callCount(), 0);
});

test('simulated reply all copies everyone else on the message, as reviewed', async () => {
  const sample = createSample();
  await sample.signIn();
  await sample.grant('readonly');
  await sample.grant('send');
  const { messages: [header] } = await sample.list(inbox);
  await assert.rejects(sample.replyAll(header, 'All', ['lou@garden.example.org']), /Review the reply again/);
  const sent = await sample.replyAll(header, 'See you all there', ['lou@garden.example.org', 'idris@garden.example.org']);
  const copy = await sample.get(sent.id);
  assert.equal(copy.headers.to, 'maya@garden.example.org');
  assert.equal(copy.headers.cc, 'lou@garden.example.org, idris@garden.example.org');
  assert.equal(copy.threadId, header.threadId);
});
