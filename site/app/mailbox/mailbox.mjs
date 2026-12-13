// One page owns the entire session. Changing client or account requires signing out.
import { createMailbox, draftAddresses, parseCc, replyAllFields, replyFields, validateDraft } from './mail.mjs';
import { createSample } from './sample.mjs';

function loadIdentity(doc) {
  if (globalThis.google?.accounts?.oauth2) return Promise.resolve();
  return new Promise((resolve, reject) => {
    const script = doc.createElement('script');
    script.src = 'https://accounts.google.com/gsi/client';
    script.onload = () => globalThis.google?.accounts?.oauth2 ? resolve() : script.onerror();
    script.onerror = () => reject(new Error('Google sign-in did not load. Check your connection and try again.'));
    doc.head.append(script);
  });
}

// Only site-supplied web clients. No configuration from the query string or mailbox data.
export function approvedClients(config = {}) {
  if (!config) return [];
  const candidates = [{ clientId: config.clientId, label: 'Default account' }, ...(Array.isArray(config.clients) ? config.clients : [])];
  const result = [];
  for (const row of candidates) {
    if (!/^\d+-[a-z0-9_-]+\.apps\.googleusercontent\.com$/i.test(row?.clientId)) continue;
    if (!result.some((c) => c.clientId === row.clientId)) result.push({ clientId: row.clientId, label: row.label || 'Client ' + (result.length + 1) });
  }
  return result;
}

const panels = ['welcome', 'permission', 'browse', 'reader', 'editor', 'preview'];
const inbox = { label: 'INBOX', name: 'Inbox', pages: [null] };
const dateFormat = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });

export function mount(doc, config, { live = createMailbox, sample = createSample, prepare = loadIdentity } = {}) {
  const $ = (id) => doc.getElementById(id);
  const set = (id, value = '') => { $(id).textContent = value; };
  const print = (message = '', failed = false) => {
    set('status', message);
    $('status').className = failed ? 'error' : '';
  };
  function element(tag, content, name) {
    const node = doc.createElement(tag);
    node.textContent = content;
    if (name) node.className = name;
    return node;
  }
  const clients = approvedClients(config);
  clients.forEach((c, index) => {
    const option = element('option', c.label);
    option.value = String(index);
    $('client').append(option);
  });
  $('configured').hidden = !clients.length;
  $('unavailable').hidden = !!clients.length;
  $('client-label').hidden = clients.length < 2;

  // Remember (G17 v0.7.0, opt-in): what this browser keeps for the chosen client is the email and permission names,
  // shown as text. A box made only to read or clear it never signs in.
  function memory() {
    const client = clients[$('client').value];
    return client ? live({ clientId: client.clientId, domain: config.domain }) : null;
  }
  function recall() {
    let kept = null;
    try { kept = memory()?.remembered?.() || null; } catch { kept = null; }
    set('remembered-email', kept ? 'Remembered: ' + kept.email : '');
    $('remembered').hidden = !kept;
    $('remember').checked = !!kept;
  }

  let current = null;
  let busy = false;
  let pendingFocus;
  function show(panel, focus) {
    for (const id of panels) $(id).hidden = id !== panel;
    pendingFocus = $(focus);
  }
  function lock(value) {
    busy = value;
    $('workspace').inert = value;
    $('workspace').setAttribute('aria-busy', String(value));
    if (!value) {
      pendingFocus?.focus();
      pendingFocus = null;
    }
  }
  function clearComposer() {
    for (const id of ['topic', 'to', 'text', 'new-cc']) $(id).value = '';
    for (const id of ['review-from', 'review-to', 'review-cc', 'review-subject', 'review-text', 'instructions', 'compose-cc']) set(id);
    $('review-cc-label').hidden = $('review-cc-list').hidden = $('compose-cc').hidden = $('draft-allow').hidden = true;
    $('send').hidden = true;
  }
  function collapseThread() {
    $('conversation').hidden = true;
    $('thread').setAttribute('aria-expanded', 'false');
    set('thread', 'Show conversation');
    set('thread-title', 'Conversation');
    set('thread-items');
  }
  function closeWarning() {
    $('changes').hidden = true;
    if (current) current.pending = null;
  }
  function clearReader() {
    collapseThread();
    closeWarning();
    for (const id of ['subject', 'body', 'from', 'recipients', 'cc', 'date']) set(id);
  }
  function reset(message = '') {
    current = null;
    clearComposer();
    clearReader();
    for (const id of ['email', 'mode', 'messages', 'labels', 'title', 'access', 'count']) set(id);
    $('query').value = '';
    $('shortcuts').checked = false;
    $('account').hidden = true;
    $('undo-bar').hidden = true;
    set('undo-note');
    show('welcome', 'sample');
    lock(false);
    recall();
    print(message);
  }

  // All awaits that can update mail content or start a new request pass through
  // this guard. A delayed result cannot enter a later session, even on sign-out.
  function check(s) {
    if (current !== s || !s.box.isSignedIn() || s.box.email() !== s.email) {
      throw new Error('Your session ended. Sign in again.');
    }
  }
  // Safari (brief 2026-12-13-safari-sign-in, item 3): when Google's window is blocked or closes at once, offer
  // "Continue with Google", which presses the same button again from a fresh tap so the browser allows the window.
  const BLOCKED = new Set(['popup_blocked', 'popup_closed']);
  let pressed = null, retryTarget = null;
  doc.addEventListener('click', (event) => {
    const button = event.target?.closest?.('button');
    if (button && button !== $('retry-google')) pressed = button;
  }, true);
  $('retry-google').addEventListener('click', () => {
    $('retry-row').hidden = true;
    const again = retryTarget;
    retryTarget = null;
    if (again) again.click();
  });
  async function action(s, task, progress = '') {
    if (busy || current !== s) return;
    $('retry-row').hidden = true;
    retryTarget = null;
    lock(true);
    print(progress);
    try {
      if (s.email) check(s);
      await task(s);
    } catch (error) {
      if (current !== s) return;
      if (!s.email || !s.box.isSignedIn() || s.box.email() !== s.email ||
          (error.name === 'GoogleApiError' && error.status === 401)) reset();
      const reason = error.reason ?? error.cause?.reason;
      if (!s.demo && BLOCKED.has(reason) && pressed) {
        print('Google\'s window was blocked or closed before it opened. Press Continue with Google to try again.', true);
        retryTarget = pressed; // fixed now: a later click elsewhere does not change what Continue repeats
        $('retry-row').hidden = false;
      } else {
        print(error.message || 'Could not complete this action.', true);
      }
    } finally {
      if (current === s) lock(false);
    }
  }
  function bind(id, task, note) {
    $(id).addEventListener('click', () => current && action(current, task, note));
  }
  function start(demo) {
    if (busy || current) return;
    const client = clients[$('client').value];
    if (!demo && !client) return;
    const s = { demo, box: demo ? sample() : live({ clientId: client.clientId, domain: config.domain, remember: $('remember').checked }) };
    current = s;
    return action(s, async () => {
      await s.box.signIn();
      if (current !== s) return;
      s.email = s.box.email();
      check(s);
      set('email', s.email);
      set('mode', demo ? 'Sample · no email leaves this page' : 'Live Gmail');
      set('signout', demo ? 'Exit sample' : 'Sign out');
      $('account').hidden = false;
      show('permission', 'list');
      print();
      // A remembered sign-in already holds the headers permission: list mail at once, as after the button.
      if (demo || s.box.has('metadata')) await initialise(s);
    }, demo ? 'Opening sample inbox…' : 'Waiting for Google…');
  }
  $('sample').addEventListener('click', () => start(true));
  $('prepare').addEventListener('click', async () => {
    if (!clients.length || busy || current) return;
    lock(true);
    print('Loading Google sign-in…');
    try {
      await prepare(doc);
      $('prepare').hidden = true;
      $('signin').hidden = false;
      pendingFocus = $('signin');
      print();
    } catch (error) { print(error.message, true); }
    finally { lock(false); }
  });
  $('signin').addEventListener('click', () => start(false));
  $('client').addEventListener('change', () => { if (!busy && !current) recall(); });
  // Unticking Remember forgets at once; ticking it keeps nothing until the next sign-in.
  $('remember').addEventListener('change', () => {
    if (busy || current || $('remember').checked) return;
    try { memory()?.forget?.(); } catch { /* storage unavailable: nothing kept */ }
    recall();
  });
  $('forget').addEventListener('click', () => {
    if (busy || current) return;
    try { memory()?.forget?.(); } catch { /* storage unavailable: nothing kept */ }
    recall();
    pendingFocus = null;
    $('remember').focus();
    print('This browser no longer remembers the account.');
  });
  $('signout').addEventListener('click', () => {
    const s = current;
    if (!s) return;
    const ending = s.box.signOut(); // Also forgets what this browser remembered, before the page shows it again.
    reset(s.demo ? 'Sample messages cleared.' : 'Signed out on this page.');
    return ending.catch(() => {
      if (!current) print('Signed out here. Check Google account permissions to remove this app’s access.', true);
    });
  });

  async function grant(s, scope) {
    if (!s.box.has(scope)) {
      try { await s.box.grant(scope); }
      catch (error) {
        // A cancelled permission popup also carries status 401 in G17.
        // Preserve the existing session only if its owner and expiry still match.
        if (error.status === 401 && s.box.isSignedIn() && s.box.email() === s.email) {
          throw new Error(error.message, { cause: error });
        }
        throw error;
      }
    }
    check(s);
    if (!s.box.has(scope)) throw new Error('The requested permission was not granted.');
  }
  async function initialise(s) {
    await grant(s, 'metadata');
    const labels = await s.box.labels();
    check(s);
    s.labels = [inbox, { label: 'STARRED', name: 'Starred' }, { label: 'SENT', name: 'Sent' }, { label: 'DRAFT', name: 'Drafts' },
      { label: 'UNREAD', name: 'Unread' }, { label: '', name: 'All mail' }, { label: 'TRASH', name: 'Bin' },
      ...labels.filter((l) => l.type === 'user').map((l) => ({ label: l.id, name: l.name }))];
    await list(s, inbox);
  }
  bind('list', initialise, 'Loading labels and headers…');

  async function list(s, view) {
    check(s);
    const { label, query, pages } = view;
    const { messages, next } = await s.box.list({
      labelIds: label ? [label] : [], ...(query ? { q: query } : {}), page: pages.at(-1), max: 10,
    });
    check(s);
    s.view = view;
    s.row = null;
    s.next = next;
    s.open = null;
    clearReader();
    $('query').value = query || '';
    $('clear').hidden = !query;
    set('title', view.name);
    set('access', s.demo
      ? 'Try from:maya or subject:"seed swap". All messages and sends are simulated.'
      : s.box.has('readonly')
        ? 'You allowed read access to your whole mailbox, so opening a message or searching does not ask again.'
        : 'Opening a message or searching asks for read access to your whole mailbox, including messages outside this list and search results.');
    set('labels');
    for (const folder of s.labels) {
      const button = element('button', folder.name);
      button.type = 'button';
      if (folder.label === label && !query) button.setAttribute('aria-current', 'true');
      button.addEventListener('click', () => action(s, () => list(s, { ...folder, pages: [null] }), 'Loading messages…'));
      $('labels').append(button);
    }
    set('messages');
    for (const m of messages) $('messages').append(messageRow(s, m));
    if (!messages.length) $('messages').append(element('p', query ? 'No matches. Change your search or clear it to return to the inbox.' : 'No messages here.'));
    const unread = messages.filter((m) => m.labelIds.includes('UNREAD')).length;
    set('count', 'Page ' + pages.length + ' · ' + messages.length + ' shown · ' + unread + ' unread here');
    $('undo-bar').hidden = !s.undo;
    $('previous').disabled = pages.length < 2;
    $('next').disabled = !next;
    show('browse', 'title');
    print();
  }
  function messageRow(s, message) {
    const { from, to, subject, date } = message.headers;
    const unread = message.labelIds.includes('UNREAD');
    const row = element('button', '', unread ? 'message unread' : 'message');
    row.type = 'button';
    row.setAttribute('aria-describedby', 'access');
    const who = s.view.label === 'SENT' ? 'To ' + (to || 'unknown') : from || 'Unknown sender';
    const headline = subject || '(No subject)';
    row.title = who + ' · ' + headline;
    const day = new Date(date);
    row.append(element('span', '', 'flag'), element('span', who), element('span', headline, 'headline'),
      element('span', Number.isNaN(day.valueOf()) ? '' : dateFormat.format(day), 'stamp'));
    row.append(element('span', unread ? 'Unread' : '', 'sr'));
    row.addEventListener('click', () => action(s, () => open(s, message.id, row), 'Opening message…'));
    return row;
  }
  bind('refresh', (s) => list(s, { ...s.view, pages: [null] }), 'Refreshing messages…');
  bind('previous', (s) => list(s, { ...s.view, pages: s.view.pages.slice(0, -1) }), 'Loading previous page…');
  bind('next', (s) => list(s, { ...s.view, pages: [...s.view.pages, s.next] }), 'Loading next page…');
  bind('clear', (s) => list(s, inbox), 'Opening inbox…');
  bind('search', async (s) => {
    const query = $('query').value.trim();
    if (!query) throw new Error('Enter a search term first.');
    await grant(s, 'readonly');
    await list(s, { query, name: 'Search results', pages: [null] });
  }, 'Searching mail…');
  $('query').addEventListener('keydown', (event) => {
    if (event.key === 'Enter' && !event.isComposing) $('search').click();
  });

  async function open(s, id, row) {
    await grant(s, 'readonly');
    const message = await s.box.get(id);
    check(s);
    s.open = message;
    s.row = row;
    const h = message.headers;
    set('subject', h.subject || '(No subject)');
    set('from', h.from || 'Unknown sender');
    set('recipients', h.to);
    set('date', h.date);
    set('cc', h.cc);
    $('cc-label').hidden = $('cc').hidden = !h.cc;
    set('body', message.text || 'There is no readable text to display. Open the original in Gmail to read it.');
    $('thread').hidden = !message.threadId;
    $('forward').disabled = !message.text;
    s.flags = new Set(message.labelIds);
    showFlags(s);
    show('reader', 'subject');
    print();
  }
  // Loading related messages is a separate action, never part of opening a row.
  // The original object remains the sole reply target throughout.
  bind('thread', async (s) => {
    if (!$('conversation').hidden) {
      collapseThread();
      pendingFocus = $('thread');
      return;
    }
    print('Loading conversation…');
    const messages = await s.box.thread(s.open.threadId);
    check(s);
    set('thread-title', 'Conversation · ' + messages.length + (messages.length === 1 ? ' message' : ' messages'));
    for (const item of messages) {
      const row = element('li', '');
      if (item.id === s.open.id) {
        row.append(element('strong', 'Selected message shown above'));
      } else {
        const { from, to, date, subject } = item.headers;
        row.append(element('strong', subject || '(No subject)'),
          element('p', 'From ' + (from || 'unknown sender') + ' · To ' + (to || 'unknown recipient')),
          element('p', date || '', 'muted small'),
          element('div', item.text || 'No readable text in this message.', 'thread-body'));
      }
      $('thread-items').append(row);
    }
    $('conversation').hidden = false;
    $('thread').setAttribute('aria-expanded', 'true');
    set('thread', 'Hide conversation');
    pendingFocus = $('thread-title');
    print();
  });
  function back(s) {
    s.open = null;
    clearReader();
    show('browse', 'title');
    pendingFocus = s.row || pendingFocus;
  }
  bind('back', back);
  // Managing mail (gmail.modify). The first change shows a warning; modify is asked for only from its button.
  function showFlags(s) {
    set('toggle-read', s.flags.has('UNREAD') ? 'Mark read' : 'Mark unread');
    set('toggle-star', s.flags.has('STARRED') ? 'Unstar' : 'Star');
    $('archive').disabled = !s.flags.has('INBOX') || s.flags.has('TRASH');
    set('bin', s.flags.has('TRASH') ? 'Restore from Bin' : 'Move to Bin');
    $('edit-draft').hidden = !s.flags.has('DRAFT');
  }
  function plan(s, id) {
    const flag = (label, on, off) => s.flags.has(label)
      ? { verb: off[0], done: off[1], change: { remove: [label] } }
      : { verb: on[0], done: on[1], change: { add: [label] } };
    if (id === 'toggle-read') return flag('UNREAD', ['mark as unread', 'Marked as unread.'], ['mark as read', 'Marked as read.']);
    if (id === 'toggle-star') return flag('STARRED', ['star', 'Starred.'], ['unstar', 'Star removed.']);
    if (id === 'edit-draft') {
      // A reply drafted elsewhere keeps its conversation only in Gmail: this page saves new messages, not replies.
      if (s.open.headers.references) throw new Error('This draft is a reply. Edit it in Gmail so it stays in its conversation.');
      return { verb: 'edit this draft', edit: true };
    }
    if (id === 'archive') return { verb: 'archive', done: 'Archived.', change: { remove: ['INBOX'] }, undo: 'archive' };
    if (s.flags.has('TRASH')) return { verb: 'restore from the Bin', done: 'Restored from the Bin.', restore: true, undo: 'restore' };
    return { verb: 'move to the Bin', done: 'Moved to the Bin.', undo: 'bin' };
  }
  async function apply(s, step) {
    const message = s.open;
    if (step.edit) {
      const draftId = await s.box.findDraft(message);
      check(s);
      compose(s, 'Edit draft');
      s.draftId = draftId;
      const to = draftAddresses(message.headers.to), cc = draftAddresses(message.headers.cc);
      $('to').value = to?.length === 1 ? to[0] : message.headers.to || '';
      $('new-cc').value = cc ? cc.join(', ') : message.headers.cc || '';
      $('topic').value = message.headers.subject || '';
      $('text').value = message.text || '';
      return print();
    }
    if (step.change) await s.box.setLabels(message, step.change);
    else if (step.restore) await s.box.untrash(message);
    else await s.box.trash(message);
    check(s);
    if (step.undo) {
      s.undo = { message, kind: step.undo };
      set('undo-note', step.done);
      await list(s, { ...s.view, pages: [null] });
      pendingFocus = $('undo');
      return print(step.done + ' Choose Undo to reverse it.');
    }
    for (const l of step.change.add || []) s.flags.add(l);
    for (const l of step.change.remove || []) s.flags.delete(l);
    showFlags(s);
    if (s.row) {
      const unread = s.flags.has('UNREAD');
      s.row.className = unread ? 'message unread' : 'message';
      s.row.children[s.row.children.length - 1].textContent = unread ? 'Unread' : ''; // the row's last span
    }
    print(step.done);
  }
  async function manage(s, id) {
    if (!s.open) return;
    const step = plan(s, id);
    if (s.demo) await grant(s, 'modify');
    if (!s.box.has('modify')) {
      s.pending = { id, message: s.open };
      set('allow-changes', 'Allow changes and ' + step.verb);
      $('changes').hidden = false;
      pendingFocus = $('changes-title');
      return print();
    }
    await apply(s, step);
  }
  for (const id of ['toggle-read', 'toggle-star', 'archive', 'bin', 'edit-draft']) bind(id, (s) => manage(s, id), 'Saving the change…');
  bind('allow-changes', async (s) => {
    const pending = s.pending;
    if (!pending || pending.message !== s.open || $('changes').hidden) return;
    await grant(s, 'modify');
    closeWarning();
    await apply(s, plan(s, pending.id));
  }, 'Waiting for permission to change mail…');
  bind('cancel-changes', () => {
    closeWarning();
    pendingFocus = $('subject');
    print('Nothing was changed.');
  });
  bind('undo', async (s) => {
    const undo = s.undo;
    if (!undo) return;
    if (s.demo) await grant(s, 'modify');
    if (undo.kind === 'bin') await s.box.untrash(undo.message);
    else if (undo.kind === 'restore') await s.box.trash(undo.message);
    else await s.box.setLabels(undo.message, { add: ['INBOX'] });
    check(s);
    s.undo = null;
    set('undo-note');
    await list(s, { ...s.view, pages: [null] });
    print({ bin: 'Restored from the Bin.', restore: 'Moved back to the Bin.' }[undo.kind] || 'Moved back to the Inbox.');
  }, 'Undoing…');

  function compose(s, type) {
    const original = s.open;
    const replying = type === 'Reply' || type === 'Reply all';
    const fields = type === 'Reply all' ? replyAllFields(original, s.email) : replying ? replyFields(original) : { to: '', subject: '' };
    s.reply = replying ? original : null;
    s.all = type === 'Reply all';
    s.draftId = null;
    $('save-draft').hidden = replying;
    set('compose-cc', fields.cc?.length ? 'Cc · ' + fields.cc.join(', ') : '');
    $('compose-cc').hidden = !fields.cc?.length;
    $('cc-field').hidden = replying;
    set('compose-title', type);
    $('topic').readOnly = $('to').readOnly = replying;
    $('to').value = fields.to;
    $('topic').value = fields.subject;
    $('text').value = '';
    if (type === 'Forward') {
      const h = original.headers;
      $('topic').value = 'Fwd: ' + (h.subject || '(No subject)');
      $('text').value = '\n\nForwarded message\nFrom: ' + (h.from || '') + '\nDate: ' + (h.date || '') +
        '\nSubject: ' + (h.subject || '') + '\n\n' + original.text;
    }
    show('editor', replying ? 'text' : 'to');
  }
  bind('compose', (s) => compose(s, 'New message'));
  bind('reply', (s) => compose(s, 'Reply'));
  bind('reply-all', (s) => compose(s, 'Reply all'));
  bind('forward', (s) => compose(s, 'Forward'));
  // Drafts: a new message or a forward. Saving asks for gmail.modify from this button, after a warning.
  async function saveDraft(s) {
    const fields = { to: $('to').value, subject: $('topic').value, text: $('text').value, cc: parseCc($('new-cc').value) };
    validateDraft(fields);
    if (s.demo) await grant(s, 'modify');
    if (!s.box.has('modify')) {
      $('draft-allow').hidden = false;
      pendingFocus = $('draft-allow-title');
      return print();
    }
    const { id } = await s.box.saveDraft(fields, s.draftId);
    check(s);
    s.draftId = id;
    print('Draft saved. You can find it in Drafts.');
  }
  bind('save-draft', saveDraft, 'Saving the draft…');
  bind('allow-draft', async (s) => {
    if ($('draft-allow').hidden || $('editor').hidden) return;
    await grant(s, 'modify');
    $('draft-allow').hidden = true;
    await saveDraft(s);
  }, 'Waiting for permission to change mail…');
  bind('cancel-draft', () => {
    $('draft-allow').hidden = true;
    pendingFocus = $('save-draft');
    print('The draft was not saved.');
  });
  bind('discard', (s) => {
    const kept = s.draftId;
    s.draftId = null;
    clearComposer();
    s.reply = null;
    s.all = false;
    if (s.open) show('reader', 'subject');
    else show('browse', 'compose');
    if (kept) print('Closed. The saved draft stays in Drafts.');
  });

  // A held modify also lets G17 send (the warning before it says so).
  const maySend = (s) => s.box.has('send') || s.box.has('modify');
  function review(s) {
    const allowed = maySend(s);
    $('allow').hidden = s.demo || allowed;
    $('send').hidden = !s.demo && !allowed;
    set('send', s.demo ? 'Simulate send' : 'Confirm and send');
    const count = s.preview.cc.length ? ' It goes to ' + (s.preview.cc.length + 1) + ' people: everyone listed in To and Cc.' : '';
    set('instructions', s.demo ? 'The message will appear in the sample Sent folder. Nobody will receive it.' + count
      : allowed ? 'Confirm to send this message through your Gmail account.' + count
        : 'Allow this page to send mail on your behalf. You will still need to confirm this message.');
    show('preview', 'review-title');
    print();
  }
  bind('review', (s) => {
    const fields = s.all ? replyAllFields(s.reply, s.email) : s.reply ? replyFields(s.reply) : { to: $('to').value, subject: $('topic').value };
    // Typed Cc only on a new message or a forward; Reply all keeps its own list, worked out from the original.
    const typed = s.reply ? [] : parseCc($('new-cc').value);
    const draft = validateDraft({ to: fields.to, subject: fields.subject, text: $('text').value, cc: typed });
    const cc = Object.freeze([...(s.all ? fields.cc : draft.cc) || []]);
    s.preview = Object.freeze({ ...draft, cc });
    set('review-from', s.email);
    set('review-to', s.preview.to);
    // Every address that will receive a reply all, one per line, as sent.
    set('review-cc');
    for (const address of cc) $('review-cc').append(element('li', address));
    $('review-cc-label').hidden = $('review-cc-list').hidden = !cc.length;
    set('review-subject', s.preview.subject);
    set('review-text', s.preview.text);
    review(s);
  });
  bind('edit', (s) => {
    s.preview = null;
    show('editor', 'text');
  });
  bind('allow', async (s) => {
    await grant(s, 'send');
    review(s);
  }, 'Waiting for permission to send…');
  bind('send', async (s) => {
    if (!s.preview || $('preview').hidden || $('send').hidden) return;
    if (s.demo) await grant(s, 'send');
    check(s);
    if (!maySend(s)) throw new Error('Please review the message and allow sending.');
    const draft = s.preview;
    const fromDrafts = Boolean(s.draftId) && s.view?.label === 'DRAFT';
    s.preview = null;
    $('send').hidden = true;
    try {
      if (s.draftId) await s.box.sendDraft(s.draftId, draft);
      else if (s.all) await s.box.replyAll(s.reply, draft.text, draft.cc);
      else if (s.reply) await s.box.reply(s.reply, draft.text);
      else await s.box.send(draft);
    } catch (error) {
      if (current !== s) return;
      set('instructions', 'Delivery was not confirmed. Check Sent before trying again. You can edit the message to review it again.');
      throw error;
    }
    check(s);
    clearComposer();
    s.reply = null;
    s.all = false;
    s.draftId = null;
    back(s);
    if (fromDrafts) await list(s, { ...s.view, pages: [null] });
    print(s.demo ? 'Simulated send complete. Choose Sent to view the copy.' : 'Message sent. Choose Sent to view the copy.');
  }, 'Sending…');

  // Clear visible content on history navigation, including browser back-forward cache.
  doc.defaultView.addEventListener('pagehide', () => reset());
  recall();
  doc.addEventListener('visibilitychange', () => {
    if (current?.email && !current.box.isSignedIn()) reset('Your session ended. Sign in again.');
  });
  doc.addEventListener('keydown', (event) => {
    if (busy || event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey || event.isComposing ||
        /^(INPUT|TEXTAREA|SELECT)$/.test(event.target.tagName)) return;
    if (event.key === 'Escape' && !$('reader').hidden) return $('back').click();
    if (!$('shortcuts').checked) return;
    const key = event.key.toLowerCase();
    if (!$('browse').hidden) {
      if (key === '/') { event.preventDefault(); $('query').focus(); }
      if (key === 'c' && !event.repeat) $('compose').click();
      if (key === 'j' || key === 'k') {
        const rows = [...$('messages').children].filter((el) => el.tagName === 'BUTTON');
        const index = rows.indexOf(doc.activeElement);
        const next = index < 0 ? 0 : index + (key === 'j' ? 1 : -1);
        rows[next]?.focus();
      }
    } else if (!$('reader').hidden && !event.repeat) {
      if (key === 'r') return $('reply').click();
      if (key === 'a') return $('reply-all').click();
      if (key === 'f' && !$('forward').disabled) $('forward').click();
      if (key === 'u') return $('back').click();
    }
  });
}

if (typeof document !== 'undefined') mount(document, window.GMAIL_CONFIG);
