// G28 provides the tool's only sign-in, Gmail API and MIME implementation.
// The mailbox never grants access or sends a message automatically.
import { createSession, messageText, SessionError } from '../gmail-session.mjs';
import { USERINFO_URL } from '../vendor/g17/v0.8.0/index.mjs';

export const MAX_BODY_BYTES = 24000;
export const MAX_SUBJECT_BYTES = 240;
const encoder = new TextEncoder();
const address = /^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+$/i;
const controls = /[\x00-\x1f\x7f\u2028\u2029\u202a-\u202e\u2066-\u2069]/u;

function recipient(value) {
  if (typeof value !== 'string' || controls.test(value)) throw new Error('Enter one email address.');
  const to = value.trim();
  if (to.length > 254 || to.indexOf('@') > 64 || !address.test(to) || /^\.|\.\.|\.@/.test(to)) {
    throw new Error('Enter one email address without a display name.');
  }
  return to;
}

function subjectLine(value) {
  if (typeof value !== 'string' || !value.trim() || controls.test(value)) throw new Error('Enter a subject on one line.');
  const subject = value.trim();
  if (encoder.encode(subject).length > MAX_SUBJECT_BYTES) throw new Error('Use a shorter subject (240 bytes at most).');
  return subject;
}

export function validateDraft({ to, subject, text, cc }) {
  if (typeof text !== 'string' || !text.trim() || text.includes('\0')) throw new Error('Enter a plain-text message.');
  if (encoder.encode(text).length > MAX_BODY_BYTES) throw new Error('Use a shorter message (24,000 bytes at most).');
  const draft = { to: recipient(to), subject: subjectLine(subject), text };
  if (cc?.length) draft.cc = ccList(cc, draft.to);
  return draft;
}

// Cc typed on a new message or a forward: plain addresses separated by commas, once each, never the To address.
export function parseCc(value) {
  if (typeof value !== 'string' || controls.test(value)) throw new Error('Enter Cc addresses separated by commas.');
  return value.split(',').map((item) => item.trim()).filter(Boolean);
}
function ccList(cc, to) {
  if (!Array.isArray(cc)) throw new Error('Enter Cc addresses separated by commas.');
  const seen = new Set([to.toLowerCase()]);
  const out = [];
  for (const item of cc) {
    const a = recipient(item);
    if (seen.has(a.toLowerCase())) continue;
    seen.add(a.toLowerCase());
    out.push(a);
  }
  if (out.length + 1 > MAX_RECIPIENTS) throw new Error(`A message can go to ${MAX_RECIPIENTS} recipients at most.`);
  return out;
}

// Resolve the exact single address visible at review. Discard display names,
// reject multi-address or ambiguous fields and never carry over Cc or Bcc.
export function replyFields(original) {
  const h = original?.headers;
  if (!original?.threadId || !h) throw new Error('Choose a message to reply to.');
  const raw = h['reply-to'] ?? h.from;
  if (typeof raw !== 'string' || controls.test(raw)) throw new Error('This message has no safe reply address.');
  const match = /^(?:"[^"]*"\s*|[^<>,;@"]*)<([^<>]+)>$/.exec(raw.trim());
  const to = recipient(match ? match[1] : raw);
  const value = h.subject || '';
  const subject = subjectLine(/^re:/i.test(value) ? value : 'Re: ' + value);
  return { to, subject };
}

// Reply all, worked out as G17 v0.5.0 replyAll does (gmail.mjs): To is the Reply-To or From, Cc is the original To
// and Cc, without that address or the signed-in one, once each (case ignored). G17 does not export its parser, so
// this follows its rules (split on commas outside quotes and brackets; a bare address, or a name and the address in
// matched brackets) and then keeps the address only. Anything it cannot check refuses the whole reply all.
export const MAX_RECIPIENTS = 50;
const MAX_LIST = 50 * 320;
const EMAIL = "[A-Za-z0-9.!#$%&'*+/=?^_`{|}~-]+@[A-Za-z0-9-]+(?:\\.[A-Za-z0-9-]+)+";
const BARE = new RegExp(`^<?(${EMAIL})>?$`);
const NAMED = new RegExp(`^(?:"[^"\\\\]*"|[^<>@",;\\\\]*?)\\s*<(${EMAIL})>$`);
function splitList(header) {
  const s = String(header || '');
  if (s.length > MAX_LIST) throw new Error('This message has too many recipients to reply to all.');
  const out = [];
  let quoted = false, angle = false, start = 0;
  for (let k = 0; k < s.length; k++) {
    const c = s[k];
    if (c === '"' && !angle) quoted = !quoted;
    else if (c === '<' && !quoted) angle = true;
    else if (c === '>' && !quoted) angle = false;
    else if (c === ',' && !quoted && !angle) { out.push(s.slice(start, k)); start = k + 1; }
  }
  out.push(s.slice(start));
  return out.map((x) => x.trim()).filter(Boolean);
}
function plainAddress(item) {
  const unsafe = 'This message has an address this page cannot check. Reply to the sender only.';
  if (item.length > 320 || controls.test(item)) throw new Error(unsafe);
  const bare = BARE.exec(item);
  const found = bare && (item[0] === '<') === item.endsWith('>') ? bare[1] : NAMED.exec(item)?.[1];
  if (!found) throw new Error(unsafe);
  try { return recipient(found); } catch { throw new Error(unsafe); }
}

/** replyAllFields(original, me) -> { to, cc: [addresses], subject }: exactly the recipients replyAll sends to. */
export function replyAllFields(original, me = '') {
  const { to, subject } = replyFields(original);
  const h = original.headers;
  const seen = new Set([to.toLowerCase(), String(me).toLowerCase()]);
  const cc = [];
  for (const item of [...splitList(h.to), ...splitList(h.cc)]) {
    const a = plainAddress(item);
    if (seen.has(a.toLowerCase())) continue;
    seen.add(a.toLowerCase());
    cc.push(a);
    if (cc.length + 1 > MAX_RECIPIENTS) break;
  }
  if (cc.length + 1 > MAX_RECIPIENTS) {
    throw new Error(`Reply all is limited to ${MAX_RECIPIENTS} recipients and this message has more. Reply to the sender instead.`);
  }
  return { to, cc, subject };
}

// Only Gmail's own system labels this page uses, or a user label id from labels().
const LABEL = /^(?:INBOX|UNREAD|STARRED|IMPORTANT|SPAM|Label_[A-Za-z0-9_-]{1,64})$/;
// The plain addresses of a To or Cc header, for a draft opened to edit; null when any cannot be read as one.
export function draftAddresses(header) {
  try { return splitList(header).map(plainAddress); }
  catch { return null; }
}

// A draft opened to edit: only one this page can rewrite without losing anything. Plain text only (no HTML
// part, so not one written in Gmail), no attachment, not a reply, one To address, readable Cc. Else: edit it in Gmail.
export function draftFields({ headers = {}, payload } = {}) {
  const inGmail = (why) => { throw new Error(why + ' Edit it in Gmail so nothing is lost.'); };
  if (headers.references || headers['in-reply-to']) inGmail('This draft is a reply.');
  (function walk(p, depth) {
    if (!p || depth > 30) inGmail('This draft has content this page cannot read.');
    if (p.filename || p.body?.attachmentId) inGmail('This draft has an attachment.');
    if (Array.isArray(p.parts)) return p.parts.forEach((c) => walk(c, depth + 1));
    if (!/^text\/plain$/i.test(p.mimeType || '')) inGmail('This draft has formatting this page cannot keep.');
  })(payload, 0);
  const to = draftAddresses(headers.to), cc = headers.cc ? draftAddresses(headers.cc) : [];
  if (to?.length !== 1 || !cc) inGmail('This draft has more than one To address, or an address this page cannot check.');
  return { to: to[0], cc, subject: headers.subject || '', text: messageText({ payload }).text };
}

export function labelChange(add, remove) {
  const ok = (list) => Array.isArray(list) && list.length <= 10 && list.every((l) => typeof l === 'string' && LABEL.test(l));
  if (!ok(add) || !ok(remove) || add.some((l) => remove.includes(l)) || !add.length && !remove.length) {
    throw new Error('Not a label change this page makes.');
  }
  return { add: [...add], remove: [...remove] };
}

function replyTarget(original) {
  const { to, subject } = replyFields(original);
  const id = original.headers['message-id'];
  if (!/^<[^<>\s]+>$/.test(id) || controls.test(id) || id.length > 900) {
    throw new Error('There is no usable Message-ID. Start a new message instead.');
  }
  // Keep the most recent references within a single MIME header line.
  const ids = (original.headers.references || '').split(/\s+/).filter((s) => /^<[^<>\s]+>$/.test(s) && !controls.test(s));
  let references = '';
  for (const ref of ids.reverse()) {
    if (references.length + ref.length + id.length > 970) break;
    references = (ref + ' ' + references).trim();
  }
  return { threadId: original.threadId, headers: { from: to, subject, 'message-id': id, references } };
}

// Give G17 only inline parts. A forwarded mail or a text attachment without a
// filename must not become part of the preview or a forwarded draft.
function inline(part, depth = 0) {
  if (!part || depth > 30 || part.filename || part.body?.attachmentId) return null;
  if (part.headers?.some((h) => h.name.toLowerCase() === 'content-disposition' && /^\s*attachment\b/i.test(h.value))) return null;
  if (/^multipart\//i.test(part.mimeType)) {
    return { parts: (part.parts || []).map((p) => inline(p, depth + 1)).filter(Boolean) };
  }
  if (!/^text\/(plain|html)$/i.test(part.mimeType) || part.parts || typeof part.body?.data !== 'string') return null;
  return /^[\w+/-]*={0,2}$/.test(part.body.data) && part.body.data.length % 4 !== 1 ? part : null;
}

function bodyText(payload) {
  try { return messageText({ payload: inline(payload) }).text || null; }
  catch { return null; } // An unreadable part must not block the rest of a thread.
}

// remember: the person's Remember tick (G17 v0.7.0, off by default). With it, Sign in restores every permission
// granted before on this browser in one step; every check below still runs on that sign-in.
export function createMailbox({ clientId, domain, remember = false, env = {} } = {}) {
  let generation = 0;
  let memory = null;
  let sending = false;
  let authorising = false;
  const owners = new WeakMap();

  function newSession() {
    // G17 checks the domain and verified address. Also pin this mailbox to
    // that address on every later grant, before G17 accepts the new account.
    const request = env.fetch || ((...args) => globalThis.fetch(...args));
    const current = createSession({ clientId, domain, remember: remember === true, env: {
      ...env,
      async fetch(url, init) {
        const response = await request(url, { ...init, redirect: 'error', cache: 'no-store' });
        if (!response.ok || url !== USERINFO_URL) return response;
        const profile = await response.json();
        const address = current.email();
        if (address && address !== String(profile.email || '').toLowerCase()) {
          throw new SessionError(403, 'Choose the account already signed in, or sign out before switching.');
        }
        return { ok: true, json: async () => profile };
      },
    } });
    return current;
  }
  let session = newSession();
  // What this browser remembers is read and cleared through a session that never signs in, so the page can show
  // it, and Forget or Sign out can clear it, whether or not this sign-in was asked to remember.
  const kept = () => memory || (memory = createSession({ clientId, domain, remember: true, env }));

  async function authorise(name) {
    if (authorising) throw new Error('Finish the current sign-in first.');
    if (!name) generation++; // A fresh sign-in invalidates every prior message object.
    const current = session;
    authorising = true;
    try {
      const result = await (name ? current.grant([name]) : current.signIn());
      if (session !== current || !current.isSignedIn()) {
        await current.signOut();
        throw new SessionError(401, 'This sign-in has ended.');
      }
      return result;
    } finally {
      if (session === current) authorising = false;
    }
  }

  function requireCurrent(start) {
    if (start !== generation || !session.isSignedIn()) throw new SessionError(401, 'Sign in again to continue.');
  }

  function view({ id, threadId, labelIds, headers, payload }, full, start) {
    requireCurrent(start);
    const message = Object.freeze({
      id, threadId, labelIds: Object.freeze(labelIds), headers: Object.freeze(headers),
      ...(full ? { text: bodyText(payload) } : {}),
    });
    owners.set(message, start);
    return message;
  }

  async function read(id, full, start) {
    requireCurrent(start);
    return view(await session.gmail.get(id, { full }), full, start);
  }

  async function thread(id) {
    const start = generation;
    requireCurrent(start);
    const result = await session.gmail.thread(id, { full: true });
    requireCurrent(start);
    return result.messages.map((message) => view(message, true, start));
  }

  async function list({ labelIds = ['INBOX'], q, page, max = 20 } = {}) {
    const start = generation;
    requireCurrent(start);
    const result = await session.gmail.list({ labelIds, q: q?.trim() || undefined, page, max });
    requireCurrent(start);
    const messages = [];
    // Limit concurrency and preserve Gmail's order. A message deleted between
    // list and get should not make its neighbours disappear.
    for (let i = 0; i < result.messages.length; i += 4) {
      const group = await Promise.all(result.messages.slice(i, i + 4).map(async ({ id }) => {
        try { return await read(id, false, start); }
        catch (e) { if (e.status !== 404) throw e; return null; }
      }));
      requireCurrent(start);
      messages.push(...group.filter(Boolean));
    }
    return { messages, next: result.next };
  }

  async function change(message, operation) {
    const start = generation;
    requireCurrent(start);
    if (owners.get(message) !== start) throw new Error('Reopen the message in this account before changing it.');
    if (!session.has('modify')) throw new Error('Allow mailbox changes first.');
    const result = await operation(message.id);
    requireCurrent(start);
    return result;
  }

  async function deliver(operation) {
    requireCurrent(generation);
    if (sending) throw new Error('A message is already being sent.');
    sending = true;
    try { return await operation(); }
    finally { sending = false; }
  }

  return {
    isSignedIn: () => session.isSignedIn(),
    email: () => session.isSignedIn() ? session.email() : '',
    has: (name) => session.has(name),
    signIn() { return authorise(); },
    /** { email, scopes, expires } this browser remembers for this client, or null. Never a token. */
    remembered: () => (clientId ? kept().remembered() : null),
    /** Forget the remembered account on this browser. A sign-in in progress on this page is not ended. */
    forget() { kept().forget(); },
    signOut() {
      const previous = session;
      generation++;
      authorising = false;
      session = newSession();
      kept().forget();
      return previous.signOut();
    },
    async grant(name) {
      requireCurrent(generation);
      if (!['metadata', 'readonly', 'send', 'modify'].includes(name)) throw new Error('Unknown Gmail permission.');
      return authorise(name);
    },
    async labels() {
      const start = generation;
      requireCurrent(start);
      const labels = await session.gmail.labels();
      requireCurrent(start);
      return labels;
    },
    list, thread,
    get: (id) => read(id, true, generation),
    send: (draft) => deliver(() => session.gmail.send(validateDraft(draft))),
    // Managing mail (G17 v0.5.0, gmail.modify; Dinis 23:32Z). Only on a message opened in this sign-in,
    // only Gmail's own system labels or a label id from labels(), never permanent delete.
    setLabels: (message, { add = [], remove = [] } = {}) => change(message, (id) => session.gmail.modifyLabels(id, labelChange(add, remove))),
    trash: (message) => change(message, (id) => session.gmail.trash(id)),
    untrash: (message) => change(message, (id) => session.gmail.untrash(id)),
    // Drafts (G17 v0.8.0, gmail.modify): a new message or a forward, checked as a send is. Replies are not saved.
    async saveDraft(fields, draftId) {
      const start = generation;
      requireCurrent(start);
      if (!session.has('modify')) throw new Error('Allow mailbox changes first.');
      const draft = validateDraft(fields);
      const result = draftId ? await session.gmail.updateDraft(draftId, draft) : await session.gmail.createDraft(draft);
      requireCurrent(start);
      return { id: result.id };
    },
    // A message opened from Drafts in this sign-in -> { id, to, cc, subject, text } from the draft as Gmail holds it
    // now (at most 1,000 drafts are looked through), or an error when editing here would lose something (draftFields).
    findDraft: (message) => change(message, async (id) => {
      let page;
      for (let i = 0; i < 10; i++) {
        const { drafts, next } = await session.gmail.listDrafts({ max: 100, page });
        const hit = drafts.find((d) => d.messageId === id);
        if (hit) return { id: hit.id, ...draftFields((await session.gmail.getDraft(hit.id)).message) };
        if (!(page = next)) break;
      }
      throw new Error('This draft was not found. It may have been sent or deleted.');
    }),
    // Sends exactly what was reviewed: the draft is replaced by it first, then sent.
    sendDraft: (draftId, reviewed) => deliver(async () => {
      const start = generation;
      if (!session.has('modify')) throw new Error('Allow mailbox changes first.');
      const draft = validateDraft(reviewed);
      await session.gmail.updateDraft(draftId, draft);
      requireCurrent(start);
      return session.gmail.sendDraft(draftId);
    }),
    reply: (original, text) => deliver(() => {
      if (owners.get(original) !== generation) throw new Error('Reopen the message in this account before replying.');
      const target = replyTarget(original);
      validateDraft({ to: target.headers.from, subject: target.headers.subject, text });
      return session.gmail.reply(target, text);
    }),
    // reviewed: the Cc list the person confirmed. It is worked out again here and must match, then G17 gets only
    // those plain addresses, so its own reply-all rules leave the list as it was shown.
    replyAll: (original, text, reviewed) => deliver(() => {
      if (owners.get(original) !== generation) throw new Error('Reopen the message in this account before replying.');
      const target = replyTarget(original);
      const { cc } = replyAllFields(original, session.email());
      if (!Array.isArray(reviewed) || reviewed.length !== cc.length || cc.some((a, i) => a !== reviewed[i])) {
        throw new Error('The recipients changed. Review the reply again.');
      }
      validateDraft({ to: target.headers.from, subject: target.headers.subject, text });
      return session.gmail.replyAll({ ...target, headers: { ...target.headers, to: cc.join(', ') } }, text);
    }),
  };
}
