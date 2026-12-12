// G28 provides the tool's only sign-in, Gmail API and MIME implementation.
// The mailbox never grants access or sends a message automatically.
import { createSession, messageText, SessionError } from '../gmail-session.mjs';
import { USERINFO_URL } from '../vendor/g17/v0.5.0/index.mjs';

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

export function validateDraft({ to, subject, text }) {
  if (typeof text !== 'string' || !text.trim() || text.includes('\0')) throw new Error('Enter a plain-text message.');
  if (encoder.encode(text).length > MAX_BODY_BYTES) throw new Error('Use a shorter message (24,000 bytes at most).');
  return { to: recipient(to), subject: subjectLine(subject), text };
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

export function createMailbox({ clientId, domain, env = {} } = {}) {
  let generation = 0;
  let sending = false;
  let authorising = false;
  const owners = new WeakMap();

  function newSession() {
    // G17 checks the domain and verified address. Also pin this mailbox to
    // that address on every later grant, before G17 accepts the new account.
    const request = env.fetch || ((...args) => globalThis.fetch(...args));
    const current = createSession({ clientId, domain, env: {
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

  const LABEL = /^(?:INBOX|UNREAD|STARRED|IMPORTANT|SPAM|Label_[A-Za-z0-9_-]{1,64})$/;
  function labelChange(add, remove) {
    const ok = (list) => Array.isArray(list) && list.length <= 10 && list.every((l) => typeof l === 'string' && LABEL.test(l));
    if (!ok(add) || !ok(remove) || add.some((l) => remove.includes(l))) throw new Error('Not a label change this page makes.');
    return { add: [...add], remove: [...remove] };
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
    signOut() {
      const previous = session;
      generation++;
      authorising = false;
      session = newSession();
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
    reply: (original, text) => deliver(() => {
      if (owners.get(original) !== generation) throw new Error('Reopen the message in this account before replying.');
      const target = replyTarget(original);
      validateDraft({ to: target.headers.from, subject: target.headers.subject, text });
      return session.gmail.reply(target, text);
    }),
  };
}
