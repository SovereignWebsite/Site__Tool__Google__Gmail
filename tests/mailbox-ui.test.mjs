// Run with node --test tests/mailbox-ui.test.mjs. No browser, Google account or network.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { mount, approvedClients } from '../site/app/mailbox/mailbox.mjs';
import { createSample } from '../site/app/mailbox/sample.mjs';
import { createMailbox } from '../site/app/mailbox/mail.mjs';

const page = readFileSync(new URL('../site/app/mailbox/index.html', import.meta.url), 'utf8');
const clientId = '1234-mailbox.apps.googleusercontent.com';

// Exercise the actual HTML ids, event handlers and module state. Reading an
// unknown id or rendering HTML in place of plain text should fail a test.
class Node {
  constructor(tag, attrs = '') {
    this.tagName = tag.toUpperCase();
    this.hidden = /\bhidden\b/.test(attrs);
    this.disabled = /\bdisabled\b/.test(attrs);
    this.value = '';
    this.textContent = '';
    this.listeners = {};
  }
  set textContent(value) { this.children = []; this.text = value; }
  get textContent() { return this.text + this.children.map((el) => el.textContent).join(''); }
  set innerHTML(_) { assert.fail('HTML injection'); }
  append(...children) {
    if (this.tagName === 'SELECT' && !this.children.length) this.value = children[0].value;
    this.children.push(...children);
  }
  addEventListener(name, handler) { this.listeners[name] = handler; }
  setAttribute(name, value) { this[name] = value; }
  focus() { this.focused = true; }
  click() {
    assert.ok(!this.disabled && !this.hidden, 'cannot click unavailable button ' + this.textContent);
    return this.listeners.click();
  }
}
function render(cfg, env) {
  const doc = new Node('document');
  const nodes = new Map();
  for (const [html, tag, id] of page.matchAll(/<(\w+) [^>]*?\bid="([^"]+)"[^>]*>/g)) {
    assert.ok(!nodes.has(id), 'duplicate id ' + id);
    nodes.set(id, new Node(tag, html));
  }
  const $ = (id) => { assert.ok(nodes.has(id), 'unknown id ' + id); return nodes.get(id); };
  doc.createElement = (tag) => new Node(tag);
  doc.getElementById = $;
  doc.defaultView = new Node('window');
  doc.head = { append() { assert.fail('unexpected script load'); } };
  mount(doc, cfg, env);
  const click = (id) => $(id).click();
  const folder = (label) => $('labels').children.find((child) => child.textContent === label).click();
  const visible = (id) => assert.equal($(id).hidden, false, id + ' should be visible');
  return { $, click, folder, visible, doc };
}

test('synthetic mailbox, paging, label search, plain text reader, reply and forward', async () => {
  const { $, click, folder, visible } = render({}, { live() { assert.fail('unexpected Google client'); } });
  assert.ok($('configured').hidden);
  await click('sample');
  visible('browse');
  assert.equal($('messages').children.length, 10);
  assert.match($('count').textContent, /3 unread/);
  await click('next');
  assert.match($('count').textContent, /Page 2/);
  await click('previous');
  await folder('Workshops');
  assert.equal($('title').textContent, 'Workshops');
  $('query').value = 'from:maya';
  await click('search');
  assert.equal($('messages').children.length, 2);
  await $('messages').children[0].click();
  visible('reader');
  assert.match($('body').textContent, /envelopes/);
  await click('thread');
  visible('conversation');
  assert.equal($('thread-items').children.length, 2);
  assert.match($('thread-items').textContent, /seed labels/);
  await click('reply');
  visible('editor');
  assert.equal($('to').value, 'maya@garden.example.org');
  assert.ok($('to').readOnly);
  $('text').value = 'I will bring the envelopes.';
  await click('review');
  assert.equal($('review-subject').textContent, 'Re: Saturday seed swap');
  assert.ok($('allow').hidden);
  assert.equal($('send').textContent, 'Simulate send');
  await click('send');
  await folder('Sent');
  assert.match($('messages').children[0].textContent, /To maya@/);
  await $('messages').children[0].click();
  assert.equal($('body').textContent, 'I will bring the envelopes.');
  await click('thread');
  assert.equal($('thread-items').children.length, 3);
  assert.match($('thread-items').textContent, /sunflower seeds/);
  await click('thread');
  assert.ok($('conversation').hidden);
  assert.equal($('thread-items').textContent, '');
  await click('forward');
  assert.equal($('to').value, '');
  assert.match($('text').value, /I will bring/);
  await click('discard');
  await click('back');
  $('query').value = 'no such message';
  await click('search');
  assert.match($('messages').textContent, /No matches/);
  await click('clear');
  assert.equal($('title').textContent, 'Inbox');
  await click('signout');
  visible('welcome');
  for (const id of ['messages', 'email', 'subject', 'body', 'labels', 'review-text']) assert.equal($(id).textContent, '');
  for (const id of ['query', 'to', 'topic', 'text']) assert.equal($(id).value, '');
});

test('sample delivery to self is plain text throughout, including after edit and a double click', async () => {
  const { $, click, folder } = render({});
  await click('sample');
  await click('compose');
  await click('review');
  assert.equal($('status').className, 'error');
  assert.ok($('preview').hidden);
  $('to').value = $('email').textContent;
  $('topic').value = '<img src=x>';
  $('text').value = '<script>test</script>';
  await click('review');
  await click('edit');
  $('text').value += ' & revised';
  await click('review');
  $('text').value = 'changed outside preview';
  await Promise.all([click('send'), click('send')]);
  await folder('Inbox');
  assert.equal($('messages').textContent.split('<img src=x>').length, 2);
  await $('messages').children[0].click();
  assert.equal($('body').textContent, '<script>test</script> & revised');
  assert.equal($('body').children.length, 0);
});

test('only approved clients, no automatic OAuth, grant read on demand and confirm an immutable send', async () => {
  const config = { clientId, clients: [{ clientId }, { clientId: 'bad' }, { clientId: '4321-second.apps.googleusercontent.com', label: 'Second' }] };
  assert.equal(approvedClients(config).length, 2);
  const requests = [];
  const posts = [];
  let threadReads = 0;
  let cancel = false;
  const message = {
    id: 'id1', threadId: 'thread',
    payload: { headers: [{ name: 'From', value: 'sender@example.org' }], mimeType: 'text/html', body: { data: btoa('<p>Plain &amp; safe</p><img src=x>') } },
  };
  const env = {
    gis: {
      initTokenClient(opts) {
        requests.push(opts);
        return { requestAccessToken: () => opts.callback(cancel ? { error: 'access_denied' } : { scope: opts.scope, access_token: 'demo', expires_in: 3600 }) };
      },
      revoke(_, done) { done(); },
    },
    async fetch(url, init) {
      if (url.includes('userinfo')) return Response.json({ email: 'test@riskmandate.ai', email_verified: true, hd: 'riskmandate.ai' });
      if (url.endsWith('/labels')) return Response.json({ labels: [] });
      if (url.includes('/messages?')) return Response.json({ messages: [{ id: 'id1', threadId: 'thread' }] });
      if (url.includes('/messages/id1')) return Response.json(message);
      if (url.includes('/threads/thread')) {
        threadReads++;
        assert.equal(new URL(url).searchParams.get('format'), 'full');
        return Response.json({ id: 'thread', messages: [message, {
          id: 'id3', threadId: 'thread',
          payload: {
            headers: [{ name: 'From', value: 'other@example.org' }, { name: 'Subject', value: '<script>' }],
            mimeType: 'text/html', body: { data: btoa('<p>&lt;img src=x&gt;</p><script>danger</script>') },
          },
        }] });
      }
      assert.ok(url.endsWith('/messages/send'));
      posts.push(init.body);
      return Response.json({ id: 'id2', threadId: 'sent1' });
    },
  };
  let loaded = 0;
  const { $, click, visible } = render(config, {
    prepare() { loaded++; },
    live: (opts) => createMailbox({ ...opts, env }),
  });
  assert.equal(loaded, 0);
  await click('sample');
  await click('signout');
  assert.equal(loaded, 0);
  $('client').value = '1';
  await click('prepare');
  assert.equal(loaded, 1);
  assert.equal(requests.length, 0);
  await click('signin');
  visible('permission');
  assert.equal(requests[0].client_id, config.clients.at(-1).clientId);
  assert.doesNotMatch(requests[0].scope, /gmail/);
  await click('list');
  assert.match(requests[1].scope, /gmail.metadata/);
  assert.doesNotMatch(requests[1].scope, /gmail.readonly|gmail.send/);
  assert.match($('access').textContent, /whole mailbox/);
  await $('messages').children[0].click();
  assert.match(requests[2].scope, /gmail.readonly/);
  assert.equal($('body').textContent, 'Plain & safe');
  assert.equal(threadReads, 0);
  await click('thread');
  assert.equal(threadReads, 1);
  assert.equal($('thread')['aria-expanded'], 'true');
  assert.match($('thread-items').textContent, /<script>/);
  assert.match($('thread-items').textContent, /<img src=x>/);
  assert.doesNotMatch($('thread-items').textContent, /danger/);
  assert.equal($('from').textContent, 'sender@example.org');
  await click('back');
  assert.equal($('thread-items').textContent, '');
  await click('compose');
  $('to').value = 'recipient@example.org';
  $('topic').value = 'Test';
  $('text').value = 'Test body';
  await click('review');
  assert.ok($('send').hidden);
  assert.equal(requests.length, 3);
  cancel = true;
  await click('allow');
  visible('preview');
  assert.match($('status').textContent, /cancelled/);
  assert.equal($('review-text').textContent, 'Test body');
  assert.ok($('send').hidden);
  assert.equal(posts.length, 0);
  cancel = false;
  await click('allow');
  assert.equal(posts.length, 0);
  assert.match(requests[3].scope, /gmail.send/);
  assert.ok(requests.every((opts) => opts.include_granted_scopes === false));
  assert.equal($('review-to').textContent, 'recipient@example.org');
  $('to').value = 'other@example.org';
  await click('send');
  assert.equal(posts.length, 1);
  const decoded = Buffer.from(JSON.parse(posts[0]).raw, 'base64url').toString();
  assert.match(decoded, /To: recipient@example.org/);
  assert.doesNotMatch(decoded, /other@example.org/);
  await click('signout');
});

test('sign-out discards a pending read, including when another mailbox has opened', async () => {
  let resolve;
  const pending = new Promise((done) => { resolve = done; });
  const { $, click, visible, doc } = render({}, { sample: () => ({ ...createSample(), get: () => pending }) });
  await click('sample');
  const opening = $('messages').children[0].click();
  await new Promise((done) => setImmediate(done));
  await click('signout');
  await click('sample');
  resolve({ headers: {}, text: 'old account' });
  await opening;
  visible('browse');
  assert.equal($('body').textContent, '');
  await click('compose');
  $('text').value = 'unsent';
  doc.defaultView.listeners.pagehide();
  assert.equal($('text').value, '');
  assert.equal($('messages').textContent, '');
  visible('welcome');
});

test('an uncertain delivery never retries and requires a new review', async () => {
  let sends = 0;
  const { $, click, visible } = render({}, { sample: () => ({
    ...createSample(), async send() { sends++; throw new Error('Lost connection'); },
  }) });
  await click('sample');
  await click('compose');
  $('to').value = 'test@example.org';
  $('topic').value = 'Hello';
  $('text').value = 'One message';
  await click('review');
  await click('send');
  visible('preview');
  assert.match($('instructions').textContent, /Check Sent/);
  assert.ok($('send').hidden);
  await click('edit');
  await click('review');
  assert.equal(sends, 1);
});

test('letter shortcuts are opt-in and ignore typing, then reset on sign-out', async () => {
  const { $, click, doc, visible } = render({});
  const press = (key, target = $('title')) => doc.listeners.keydown({ key, target });
  await click('sample');
  press('c');
  visible('browse');
  $('shortcuts').checked = true;
  press('c', $('query'));
  visible('browse');
  press('j');
  const [first, second] = $('messages').children;
  assert.ok(first.focused);
  doc.activeElement = first;
  press('j');
  assert.ok(second.focused);
  await first.click();
  await press('r');
  visible('editor');
  await click('discard');
  await press('Escape');
  visible('browse');
  await click('signout');
  assert.equal($('shortcuts').checked, false);
});

test('declining read permission keeps headers available and expiry clears the page', async () => {
  const box = createSample();
  let expired = false;
  let attempts = 0;
  const { $, click, visible, doc } = render({ clientId }, { prepare() {}, live: () => ({
    ...box,
    isSignedIn: () => !expired && box.isSignedIn(),
    async grant(scope) {
      if (scope === 'readonly' && attempts++ === 0) throw new Error('Permission declined');
      return box.grant(scope);
    },
  }) });
  await click('prepare');
  await click('signin');
  await click('list');
  assert.equal(attempts, 0);
  $('query').value = 'from:maya';
  await click('search');
  assert.match($('status').textContent, /declined/);
  assert.equal($('messages').children.length, 10);
  assert.equal(box.has('readonly'), false);
  await click('search');
  assert.equal($('messages').children.length, 2);
  await $('messages').children[0].click();
  visible('reader');
  expired = true;
  doc.listeners.visibilitychange();
  visible('welcome');
  assert.equal($('body').textContent, '');
  assert.equal($('query').value, '');
  assert.equal($('email').textContent, '');
});

test('late conversation response cannot repopulate the page after sign-out', async () => {
  let resolve;
  const pending = new Promise((finish) => { resolve = finish; });
  const { $, click, visible } = render({}, { sample: () => ({ ...createSample(), thread: () => pending }) });
  await click('sample');
  await $('messages').children[0].click();
  const reading = click('thread');
  await click('signout');
  resolve([{ id: 'other', headers: {}, text: 'another account' }]);
  await reading;
  visible('welcome');
  assert.ok($('conversation').hidden);
  assert.equal($('thread-items').textContent, '');
  assert.equal($('body').textContent, '');
});

test('sample changes: read state, star, archive and Bin with undo, and reply all with every address reviewed', async () => {
  const { $, click, folder, visible } = render({}, { live() { assert.fail('unexpected Google client'); } });
  await click('sample');
  const first = $('messages').children[0];
  assert.equal(first.className, 'message unread');
  await first.click();
  assert.equal($('toggle-read').textContent, 'Mark read');
  assert.equal($('toggle-star').textContent, 'Unstar');
  await click('toggle-read');
  assert.ok($('changes').hidden);
  assert.equal($('toggle-read').textContent, 'Mark unread');
  assert.equal(first.className, 'message');
  assert.equal($('status').textContent, 'Marked as read.');
  await click('toggle-star');
  assert.equal($('toggle-star').textContent, 'Star');
  await click('archive');
  visible('browse');
  visible('undo-bar');
  assert.match($('status').textContent, /Archived. Choose Undo/);
  assert.doesNotMatch($('messages').children[0].textContent, /Saturday seed swap/);
  await click('undo');
  assert.ok($('undo-bar').hidden);
  assert.match($('messages').children[0].textContent, /Saturday seed swap/);
  await $('messages').children[0].click();
  await click('bin');
  assert.doesNotMatch($('messages').children[0].textContent, /Saturday seed swap/);
  await folder('All mail');
  assert.doesNotMatch($('messages').textContent, /Saturday seed swap.*Saturday seed swap/);
  await click('undo');
  assert.equal($('status').textContent, 'Restored from the Bin.');
  await folder('Inbox');
  await $('messages').children[0].click();
  await click('bin');
  await folder('Bin');
  assert.match($('messages').children[0].textContent, /Saturday seed swap/);
  await $('messages').children[0].click();
  assert.equal($('bin').textContent, 'Restore from Bin');
  assert.ok($('archive').disabled);
  await click('bin');
  assert.match($('status').textContent, /Restored from the Bin. Choose Undo/);
  assert.doesNotMatch($('messages').textContent, /Saturday seed swap/);
  await click('undo');
  assert.equal($('status').textContent, 'Moved back to the Bin.');
  assert.match($('messages').children[0].textContent, /Saturday seed swap/);
  await $('messages').children[0].click();
  await click('bin');
  await folder('Inbox');
  assert.match($('messages').children[0].textContent, /Saturday seed swap/);
  await $('messages').children[0].click();
  await click('reply-all');
  visible('editor');
  assert.equal($('to').value, 'maya@garden.example.org');
  assert.equal($('compose-cc').textContent, 'Cc · lou@garden.example.org, idris@garden.example.org');
  $('text').value = 'See you all on Saturday.';
  await click('review');
  visible('review-cc-list');
  assert.deepEqual($('review-cc').children.map((li) => li.textContent), ['lou@garden.example.org', 'idris@garden.example.org']);
  assert.match($('instructions').textContent, /goes to 3 people/);
  await click('send');
  await folder('Sent');
  await $('messages').children[0].click();
  assert.equal($('cc').textContent, 'lou@garden.example.org, idris@garden.example.org');
  await click('back');
  await click('compose');
  assert.ok(!$('cc-field').hidden);
  $('to').value = 'maya@garden.example.org';
  $('new-cc').value = 'lou@garden.example.org, Maya@garden.example.org, lou@garden.example.org';
  $('topic').value = 'Tables';
  $('text').value = 'Ten o clock.';
  await click('review');
  assert.deepEqual($('review-cc').children.map((li) => li.textContent), ['lou@garden.example.org']);
  assert.match($('instructions').textContent, /goes to 2 people/);
  await click('send');
  assert.equal($('new-cc').value, '');
  await folder('Sent');
  await $('messages').children[0].click();
  assert.equal($('cc').textContent, 'lou@garden.example.org');
  await click('reply');
  assert.ok($('cc-field').hidden);
  await click('discard');
  await click('signout');
  assert.ok($('undo-bar').hidden);
  assert.equal($('review-cc').textContent, '');
});

test('live changes: modify is asked for only from the button after the warning, never on its own', async () => {
  const requests = [];
  const posts = [];
  const headers = [{ name: 'From', value: 'sender@example.org' }, { name: 'Subject', value: 'Plan' },
    { name: 'Message-ID', value: '<id1@example.org>' }, { name: 'To', value: 'test@riskmandate.ai, Bo <bo@example.org>' },
    { name: 'Cc', value: 'cy@example.org' }];
  let labelIds = ['INBOX', 'UNREAD'];
  const message = () => ({ id: 'id1', threadId: 'thread', labelIds, payload: { headers, mimeType: 'text/plain', body: { data: btoa('Hello') } } });
  const env = {
    gis: {
      initTokenClient(opts) {
        requests.push(opts);
        return { requestAccessToken: () => opts.callback({ scope: opts.scope, access_token: 'demo', expires_in: 3600 }) };
      },
      revoke(_, done) { done(); },
    },
    async fetch(url, init = {}) {
      if (url.includes('userinfo')) return Response.json({ email: 'test@riskmandate.ai', email_verified: true, hd: 'riskmandate.ai' });
      if (init.method === 'POST') {
        posts.push({ path: new URL(url).pathname.split('/').slice(-2).join('/'), body: JSON.parse(init.body) });
        return Response.json({ id: 'id1', threadId: 'thread' });
      }
      if (url.endsWith('/labels')) return Response.json({ labels: [] });
      if (url.includes('/messages?')) return Response.json({ messages: [{ id: 'id1', threadId: 'thread' }] });
      return Response.json(message());
    },
  };
  const { $, click, visible } = render({ clientId }, { prepare() {}, live: (opts) => createMailbox({ ...opts, env }) });
  await click('prepare');
  await click('signin');
  await click('list');
  await $('messages').children[0].click();
  assert.equal(requests.length, 3);
  await click('toggle-star');
  visible('changes');
  assert.ok($('changes-title').focused);
  assert.match(page, /<section id="changes"[^]*?<p>Allowing changes lets this page read your whole mailbox, send mail as you, and change labels, read state, archive, Bin and drafts\. Nothing changes until you press a button\.<\/p>[^]*?<\/section>/);
  assert.equal($('allow-changes').textContent, 'Allow changes and star');
  assert.equal(requests.length, 3);
  await click('cancel-changes');
  assert.ok($('changes').hidden);
  assert.equal($('status').textContent, 'Nothing was changed.');
  await click('archive');
  assert.equal($('allow-changes').textContent, 'Allow changes and archive');
  assert.equal(requests.length, 3);
  assert.equal(posts.length, 0);
  await click('cancel-changes');
  await click('toggle-star');
  await click('allow-changes');
  assert.equal(requests.length, 4);
  assert.match(requests[3].scope, /gmail.modify/);
  assert.ok($('changes').hidden);
  assert.deepEqual(posts, [{ path: 'id1/modify', body: { addLabelIds: ['STARRED'], removeLabelIds: [] } }]);
  assert.equal($('toggle-star').textContent, 'Unstar');
  await click('toggle-read');
  assert.ok($('changes').hidden);
  assert.deepEqual(posts[1].body, { addLabelIds: [], removeLabelIds: ['UNREAD'] });
  await click('bin');
  visible('undo-bar');
  assert.equal(posts[2].path, 'id1/trash');
  await click('undo');
  assert.equal(posts[3].path, 'id1/untrash');
  await $('messages').children[0].click();
  await click('archive');
  assert.deepEqual(posts[4].body, { addLabelIds: [], removeLabelIds: ['INBOX'] });
  await click('undo');
  assert.deepEqual(posts[5].body, { addLabelIds: ['INBOX'], removeLabelIds: [] });
  assert.equal(requests.length, 4);

  await $('messages').children[0].click();
  await click('reply-all');
  $('text').value = 'To everyone';
  await click('review');
  assert.equal($('review-to').textContent, 'sender@example.org');
  assert.deepEqual($('review-cc').children.map((li) => li.textContent), ['bo@example.org', 'cy@example.org']);
  assert.ok($('allow').hidden);
  await click('send');
  const mime = Buffer.from(posts[6].body.raw, 'base64url').toString();
  assert.match(mime, /^To: sender@example.org\r\nCc: bo@example.org, cy@example.org\r\n/);
  assert.equal(requests.length, 4);

  headers.push({ name: 'Cc', value: Array.from({ length: 50 }, (_, i) => `p${i}@example.org`).join(', ') });
  headers.splice(4, 1);
  await $('messages').children[0].click();
  await click('reply-all');
  visible('reader');
  assert.match($('status').textContent, /limited to 50 recipients/);
  assert.equal(posts.length, 7);
  await click('signout');
});

// Remember (G17 v0.7.0, opt-in, the owner's decision of 13 Dec): the email and permission names only, never the token.
function liveGoogle(storage) {
  const requests = [];
  const posts = [];
  const message = { id: 'id1', threadId: 'thread', labelIds: ['INBOX'], payload: {
    headers: [{ name: 'From', value: 'sender@example.org' }, { name: 'Subject', value: 'Plan' }], mimeType: 'text/plain', body: { data: btoa('Hello') } } };
  const env = {
    storage,
    gis: {
      initTokenClient(opts) {
        requests.push(opts);
        return { requestAccessToken: () => opts.callback({ scope: opts.scope, access_token: 'secret-token-value', expires_in: 3600 }) };
      },
      revoke(_, done) { done(); },
    },
    async fetch(url, init = {}) {
      if (url.includes('userinfo')) return Response.json({ email: 'test@riskmandate.ai', email_verified: true, hd: 'riskmandate.ai' });
      if (init.method === 'POST') { posts.push(url); return Response.json({ id: 'id1', threadId: 'thread' }); }
      if (url.endsWith('/labels')) return Response.json({ labels: [] });
      if (url.includes('/messages?')) return Response.json({ messages: [{ id: 'id1', threadId: 'thread' }] });
      return Response.json(message);
    },
  };
  return { requests, posts, env };
}
function memoryStore() {
  const items = new Map();
  return { items, getItem: (k) => (items.has(k) ? items.get(k) : null), setItem: (k, v) => items.set(k, String(v)), removeItem: (k) => items.delete(k) };
}

test('remember is off by default: nothing kept, and the whole-mailbox warning still shows', async () => {
  const storage = memoryStore();
  const google = liveGoogle(storage);
  const { $, click } = render({ clientId }, { prepare() {}, live: (opts) => createMailbox({ ...opts, env: google.env }) });
  assert.match(page, /<label[^>]*><input id="remember" type="checkbox"[^>]*> Remember this account on this browser for 7 days<\/label>/);
  assert.match(page, /never your sign-in token\) for up to 7 days\. With it on, Sign in restores all of them at once, including reading your whole mailbox and changing mail\. Sign out or Forget clears it\./);
  assert.equal($('remember').checked, false);
  assert.ok($('remembered').hidden);
  await click('prepare');
  await click('signin');
  await click('list');
  assert.match($('access').textContent, /asks for read access to your whole mailbox/);
  await $('messages').children[0].click();
  await click('toggle-star');
  assert.equal($('changes').hidden, false);
  assert.equal(storage.items.size, 0);
  await click('signout');
});

test('remember on: kept without the token, shown at load with Forget, and Sign in restores every permission without prompts', async () => {
  const storage = memoryStore();
  let google = liveGoogle(storage);
  let page1 = render({ clientId }, { prepare() {}, live: (opts) => createMailbox({ ...opts, env: google.env }) });
  page1.$('remember').checked = true;
  await page1.click('prepare');
  await page1.click('signin');
  page1.visible('permission');
  await page1.click('list');
  await page1.$('messages').children[0].click();
  await page1.click('toggle-star');
  page1.visible('changes');
  await page1.click('allow-changes');
  assert.match(google.requests.at(-1).scope, /gmail.modify/);
  const raw = storage.items.get('g17.remember.v1.' + clientId);
  assert.deepEqual(Object.keys(JSON.parse(raw)).sort(), ['email', 'expires', 'scopes']);
  assert.equal(JSON.parse(raw).email, 'test@riskmandate.ai');
  assert.doesNotMatch(raw, /secret-token-value|token/);
  page1.doc.defaultView.listeners.pagehide();

  // A new visit: the page shows who is remembered, as text, with Forget, and the box ticked.
  google = liveGoogle(storage);
  const { $, click, visible } = render({ clientId }, { prepare() {}, live: (opts) => createMailbox({ ...opts, env: google.env }) });
  visible('remembered');
  assert.equal($('remembered-email').textContent, 'Remembered: test@riskmandate.ai');
  assert.equal($('remembered-email').children.length, 0);
  assert.equal($('remember').checked, true);
  assert.equal(google.requests.length, 0);
  await click('prepare');
  await click('signin');
  assert.equal(google.requests.length, 1);
  assert.equal(google.requests[0].login_hint, 'test@riskmandate.ai');
  for (const scope of ['gmail.metadata', 'gmail.readonly', 'gmail.modify']) assert.match(google.requests[0].scope, new RegExp(scope));
  visible('browse');
  assert.match($('access').textContent, /does not ask again/);
  await $('messages').children[0].click();
  visible('reader');
  await click('toggle-star');
  assert.ok($('changes').hidden);
  assert.equal(google.posts.length, 1);
  assert.equal(google.requests.length, 1);
  await click('signout');
  assert.equal(storage.items.size, 0);
  assert.ok($('remembered').hidden);
  assert.equal($('remember').checked, false);
});

test('Forget and unticking Remember clear what this browser keeps', async () => {
  const storage = memoryStore();
  const kept = () => storage.items.set('g17.remember.v1.' + clientId, JSON.stringify({
    email: 'test@riskmandate.ai', scopes: ['openid', 'email', 'profile', 'https://www.googleapis.com/auth/gmail.readonly'], expires: Date.now() + 3600000 }));
  kept();
  const google = liveGoogle(storage);
  const { $, click } = render({ clientId }, { prepare() {}, live: (opts) => createMailbox({ ...opts, env: google.env }) });
  assert.equal($('remembered-email').textContent, 'Remembered: test@riskmandate.ai');
  await click('forget');
  assert.equal(storage.items.size, 0);
  assert.ok($('remembered').hidden);
  assert.equal($('remember').checked, false);
  assert.match($('status').textContent, /no longer remembers/);
  kept();
  $('client').listeners.change();
  assert.equal($('remember').checked, true);
  $('remember').checked = false;
  $('remember').listeners.change();
  assert.equal(storage.items.size, 0);
  assert.ok($('remembered').hidden);
  assert.equal(google.requests.length, 0);
});

test('sample mode ignores remember and never makes a Google client', async () => {
  const { $, click, visible } = render({}, { live() { assert.fail('unexpected Google client'); } });
  $('remember').checked = true;
  await click('sample');
  visible('browse');
  await $('messages').children[0].click();
  visible('reader');
  await click('signout');
  visible('welcome');
});

test('Safari: a blocked Google window offers Continue with Google, which presses the same button again', async () => {
  let tries = 0;
  const live = () => ({
    isSignedIn: () => tries > 1, email: () => (tries > 1 ? 'test@riskmandate.ai' : ''), has: () => false,
    remembered: () => null, forget() {}, signOut: async () => {},
    signIn() {
      tries += 1;
      if (tries === 1) return Promise.reject(Object.assign(new Error('popup blocked'), { reason: 'popup_blocked' }));
      return Promise.resolve({ scopes: [] });
    },
  });
  const { $, doc } = render({ clientId }, { live, prepare: async () => {} });
  await $('prepare').click();
  const pressSignIn = () => { doc.listeners.click({ target: { closest: () => $('signin') } }); return $('signin').click(); };
  await pressSignIn();
  assert.equal(tries, 1);
  assert.equal($('retry-row').hidden, false);
  assert.match($('status').textContent, /Continue with Google/);
  // A later click elsewhere (here the client list) must not change what Continue repeats.
  doc.listeners.click({ target: { closest: () => $('client') } });
  doc.listeners.click({ target: { closest: () => $('retry-google') } });
  await $('retry-google').click();
  await new Promise((r) => setTimeout(r, 0));
  assert.equal(tries, 2);
  assert.equal($('retry-row').hidden, true);
});

test('a refusal that is not a blocked window shows the message and no Continue button', async () => {
  const live = () => ({
    isSignedIn: () => false, email: () => '', has: () => false, remembered: () => null, forget() {}, signOut: async () => {},
    signIn: () => Promise.reject(Object.assign(new Error('Sign-in was cancelled, or Google refused it.'), { reason: 'cancelled' })),
  });
  const { $, doc } = render({ clientId }, { live, prepare: async () => {} });
  await $('prepare').click();
  doc.listeners.click({ target: { closest: () => $('signin') } });
  await $('signin').click();
  assert.equal($('retry-row').hidden, true);
  assert.match($('status').textContent, /cancelled/);
});

test('sample drafts: save, close, reopen from Drafts, edit, review and send', async () => {
  const { $, click, folder, visible } = render({}, { live() { assert.fail('unexpected Google client'); } });
  await click('sample');
  await click('compose');
  assert.ok(!$('save-draft').hidden);
  $('to').value = 'maya@garden.example.org';
  $('new-cc').value = 'Lou <lou@garden.example.org>';
  $('topic').value = 'Bulb order';
  $('text').value = 'Tulips and crocus.';
  await click('save-draft');
  assert.equal($('status').className, 'error');
  $('new-cc').value = 'lou@garden.example.org';
  await click('save-draft');
  assert.equal($('status').textContent, 'Draft saved. You can find it in Drafts.');
  $('text').value = 'Tulips, crocus and alliums.';
  await click('save-draft');
  await click('discard');
  assert.equal($('status').textContent, 'Closed. The saved draft stays in Drafts.');
  await folder('Drafts');
  assert.equal($('messages').children.filter((el) => el.tagName === 'BUTTON').length, 1);
  await $('messages').children[0].click();
  assert.ok(!$('edit-draft').hidden);
  await click('edit-draft');
  visible('editor');
  assert.equal($('to').value, 'maya@garden.example.org');
  assert.equal($('new-cc').value, 'lou@garden.example.org');
  assert.equal($('topic').value, 'Bulb order');
  assert.equal($('text').value, 'Tulips, crocus and alliums.');
  $('text').value += ' Order by Friday.';
  await click('review');
  assert.deepEqual($('review-cc').children.map((li) => li.textContent), ['lou@garden.example.org']);
  await click('send');
  visible('browse');
  assert.doesNotMatch($('messages').textContent, /Bulb order/);
  await folder('Sent');
  await $('messages').children[0].click();
  assert.ok($('edit-draft').hidden);
  assert.equal($('subject').textContent, 'Bulb order');
  assert.match($('body').textContent, /alliums\. Order by Friday\./);
  await click('reply');
  assert.ok($('save-draft').hidden);
});

const plainPart = (text) => ({ mimeType: 'text/plain', body: { data: btoa(text) } });
const draftCases = [
  ['a reply drafted elsewhere', [{ name: 'To', value: 'bo@example.org' }, { name: 'References', value: '<id0@example.org>' }], plainPart('Hi'), /This draft is a reply/],
  ['a draft written in Gmail (HTML)', [{ name: 'To', value: 'bo@example.org' }],
    { mimeType: 'multipart/alternative', parts: [plainPart('Hi'), { mimeType: 'text/html', body: { data: btoa('<b>Hi</b>') } }] }, /formatting/],
  ['a draft with an attachment', [{ name: 'To', value: 'bo@example.org' }],
    { mimeType: 'multipart/mixed', parts: [plainPart('Hi'), { mimeType: 'application/pdf', filename: 'plan.pdf', body: { attachmentId: 'att1', size: 9 } }] }, /attachment/],
  ['a draft to several people', [{ name: 'To', value: 'bo@example.org, cy@example.org' }], plainPart('Hi'), /more than one To/],
  ['a plain draft', [{ name: 'To', value: 'Bo <bo@example.org>' }, { name: 'Cc', value: 'cy@example.org' }], plainPart('Hi there'), null],
];
for (const [name, extra, payload, refusal] of draftCases) {
  test(`live drafts: Save draft warns before asking for modify; Edit draft on ${name}`, async () => {
    const requests = [];
    const posts = [];
    const headers = [{ name: 'From', value: 'test@riskmandate.ai' }, { name: 'Subject', value: 'Plan' }, ...extra];
    const env = {
      gis: {
        initTokenClient(opts) {
          requests.push(opts);
          return { requestAccessToken: () => opts.callback({ scope: opts.scope, access_token: 'demo', expires_in: 3600 }) };
        },
        revoke(_, done) { done(); },
      },
      async fetch(url, init = {}) {
        if (url.includes('userinfo')) return Response.json({ email: 'test@riskmandate.ai', email_verified: true, hd: 'riskmandate.ai' });
        if (init.method === 'POST' || init.method === 'PUT') {
          posts.push({ path: new URL(url).pathname.split('/').slice(-2).join('/'), method: init.method });
          return Response.json({ id: 'd1', message: { id: 'm1', threadId: 'm1' } });
        }
        if (url.endsWith('/labels')) return Response.json({ labels: [] });
        if (url.includes('/messages?')) return Response.json({ messages: [{ id: 'id1', threadId: 'thread' }] });
        if (url.includes('/drafts?')) return Response.json({ drafts: [{ id: 'd1', message: { id: 'id1' } }] });
        const message = { id: 'id1', threadId: 'thread', labelIds: ['DRAFT'], payload: { headers, ...payload } };
        if (url.includes('/drafts/d1')) return Response.json({ id: 'd1', message });
        return Response.json(message);
      },
    };
    const { $, click, folder, visible } = render({ clientId }, { prepare() {}, live: (opts) => createMailbox({ ...opts, env }) });
    await click('prepare');
    await click('signin');
    await click('list');
    await click('compose');
    $('to').value = 'bo@example.org';
    $('topic').value = 'Plan';
    $('text').value = 'Draft text';
    const asked = requests.length;
    await click('save-draft');
    visible('draft-allow');
    assert.ok($('draft-allow-title').focused);
    assert.equal(requests.length, asked);
    await click('cancel-draft');
    assert.ok($('draft-allow').hidden);
    assert.equal($('status').textContent, 'The draft was not saved.');
    await click('save-draft');
    await click('allow-draft');
    assert.match(requests.at(-1).scope, /gmail.modify/);
    assert.deepEqual(posts, [{ path: 'me/drafts', method: 'POST' }]);
    assert.equal($('status').textContent, 'Draft saved. You can find it in Drafts.');
    await click('discard');
    await folder('Drafts');
    await $('messages').children[0].click();
    assert.ok(!$('edit-draft').hidden);
    await click('edit-draft');
    if (refusal) {
      assert.match($('status').textContent, refusal);
      assert.match($('status').textContent, /Edit it in Gmail/);
      visible('reader');
      assert.equal(posts.length, 1);
      return;
    }
    visible('editor');
    assert.equal($('to').value, 'bo@example.org');
    assert.equal($('new-cc').value, 'cy@example.org');
    assert.equal($('text').value, 'Hi there');
    await click('review');
    await click('send');
    assert.deepEqual(posts.slice(1), [{ path: 'drafts/d1', method: 'PUT' }, { path: 'drafts/send', method: 'POST' }]);
  });
}
