// Google Identity Services and account checks live in the tool's G8 session.
// G17 owns Gmail API requests and MIME generation. No automatic grants or sends.
import { createSession, SessionError } from '../gmail-session.mjs';
import { createGmail } from './vendor/g17/v0.3.0/gmail.mjs';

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

// Do not render HTML, fetch remote content, traverse forwarded messages or
// treat a text attachment as the body. Null means no readable inline part.
function plainText(part, depth = 0) {
  if (!part || depth > 16 || part.filename || part.body?.attachmentId) return null;
  const header = (name) => part.headers?.find((h) => h.name.toLowerCase() === name)?.value || '';
  if (/^\s*attachment\b/i.test(header('content-disposition'))) return null;
  if (/^multipart\//i.test(part.mimeType)) {
    for (const child of part.parts || []) {
      const text = plainText(child, depth + 1);
      if (text !== null) return text;
    }
  }
  if (!/^text\/plain$/i.test(part.mimeType) || typeof part.body?.data !== 'string') return null;
  const charset = /\bcharset\s*=\s*"?([^";\s]+)/i.exec(header('content-type'))?.[1] || 'utf-8';
  try {
    const bytes = atob(part.body.data.replace(/-/g, '+').replace(/_/g, '/'));
    return new TextDecoder(charset).decode(Uint8Array.from(bytes, (c) => c.charCodeAt(0)));
  } catch { return null; }
}

export function createMailbox({ clientId, env } = {}) {
  const session = createSession({ clientId, env });
  const gmail = createGmail(session);
  let generation = 0;
  let sending = false;
  const owners = new WeakMap();

  function requireCurrent(start) {
    if (start !== generation || !session.isSignedIn()) throw new SessionError(401, 'Sign in again to continue.');
  }

  async function read(id, full, start) {
    requireCurrent(start);
    const { threadId, labelIds, headers, payload } = await gmail.get(id, { full });
    requireCurrent(start);
    const message = Object.freeze({
      id, threadId, labelIds: Object.freeze(labelIds), headers: Object.freeze(headers),
      ...(full ? { text: plainText(payload) } : {}),
    });
    owners.set(message, start);
    return message;
  }

  async function list({ labelIds = ['INBOX'], q, page, max = 20 } = {}) {
    const start = generation;
    requireCurrent(start);
    const result = await gmail.list({ labelIds, q: q?.trim() || undefined, page, max });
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

  async function deliver(operation) {
    requireCurrent(generation);
    if (sending) throw new Error('A message is already being sent.');
    sending = true;
    try { return await operation(); }
    finally { sending = false; }
  }

  return {
    isSignedIn: session.isSignedIn,
    email: session.email,
    has: session.has,
    signIn() { generation++; return session.signIn(); },
    signOut() { generation++; return session.signOut(); },
    async grant(name) {
      requireCurrent(generation);
      if (!['metadata', 'readonly', 'send'].includes(name)) throw new Error('Unknown Gmail permission.');
      return session.grant([name]);
    },
    async labels() {
      const start = generation;
      requireCurrent(start);
      const labels = await gmail.labels();
      requireCurrent(start);
      return labels;
    },
    list,
    get: (id) => read(id, true, generation),
    send: (draft) => deliver(() => gmail.send(validateDraft(draft))),
    reply: (original, text) => deliver(() => {
      if (owners.get(original) !== generation) throw new Error('Reopen the message in this account before replying.');
      const target = replyTarget(original);
      validateDraft({ to: target.headers.from, subject: target.headers.subject, text });
      return gmail.reply(target, text);
    }),
  };
}
