// gmail.mjs: Gmail through the shared session (token.mjs createSession with GMAIL_SCOPES and GMAIL_HOSTS), G26.
// Metadata first: labels, message lists and headers need gmail.metadata (or readonly). Searching and reading a whole
// message need gmail.readonly, a restricted scope, asked for only by an explicit grant. Sending needs gmail.send.
// Each call checks its permission before any request. Messages are plain text; headers are refused if they hold a
// line break, so a caller's text can never add a header (no Bcc injection).
import { GoogleApiError, check } from './errors.mjs';

export const GMAIL_SCOPES = Object.freeze({
  metadata: 'https://www.googleapis.com/auth/gmail.metadata',
  readonly: 'https://www.googleapis.com/auth/gmail.readonly',
  send: 'https://www.googleapis.com/auth/gmail.send',
});
export const GMAIL_HOSTS = Object.freeze(['gmail.googleapis.com']);
const API = 'https://gmail.googleapis.com/gmail/v1/users/me';
const ID = /^[A-Za-z0-9_-]{1,64}$/;
const HEADERS = ['From', 'To', 'Cc', 'Subject', 'Date', 'Message-ID', 'References', 'Reply-To'];
const ADDRESS = /^(?:[^<>@\r\n]*<)?[A-Za-z0-9.!#$%&'*+/=?^_`{|}~-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)+>?$/;

const enc = new TextEncoder();
const b64 = (bytes) => btoa(String.fromCharCode(...bytes));
const b64url = (s) => b64(enc.encode(s)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const noBreak = (v, what) => { if (/[\r\n]/.test(String(v))) throw new GoogleApiError(0, `line breaks are not allowed in ${what}`); return String(v); };
const word = (s) => (/^[\x20-\x7e]*$/.test(s) ? s : `=?UTF-8?B?${b64(enc.encode(s))}?=`); // RFC 2047 for non-ASCII
function addresses(v, what) {
  const list = (Array.isArray(v) ? v : [v]).filter((x) => x !== undefined && x !== '');
  if (list.length > 50) throw new GoogleApiError(0, `at most 50 addresses in ${what}`);
  for (const a of list) { noBreak(a, what); if (!ADDRESS.test(String(a).trim())) throw new GoogleApiError(0, `not an email address in ${what}: ${a}`); }
  return list.map((a) => String(a).trim()).join(', ');
}
function message({ to, cc, subject = '', text = '', extra = [] }) {
  const lines = [`To: ${addresses(to, 'To')}`];
  if (cc && (Array.isArray(cc) ? cc.length : true)) lines.push(`Cc: ${addresses(cc, 'Cc')}`);
  lines.push(`Subject: ${word(noBreak(subject, 'the subject'))}`);
  for (const [k, v] of extra) lines.push(`${k}: ${noBreak(v, k)}`);
  lines.push('MIME-Version: 1.0', 'Content-Type: text/plain; charset=UTF-8', 'Content-Transfer-Encoding: base64');
  const body = b64(enc.encode(String(text))).replace(/.{76}/g, '$&\r\n');
  return `${lines.join('\r\n')}\r\n\r\n${body}`;
}
const headerMap = (payload) => Object.fromEntries((payload?.headers || []).map((h) => [String(h.name).toLowerCase(), String(h.value)]));

/** createGmail(session) -> { labels, list, get, send, reply }; session from createSession({ scopes: GMAIL_SCOPES, hosts: GMAIL_HOSTS, ... }). */
export function createGmail(session) {
  const need = (...names) => { if (!names.some((n) => session.has(n))) throw new GoogleApiError(0, `needs Gmail permission: ${names.join(' or ')} (ask with grant() from a user action)`); };
  const id = (v) => { if (!ID.test(String(v))) throw new GoogleApiError(0, `not a Gmail id: ${v}`); return String(v); };
  const getJson = async (url, what) => (await check(await session.fetch(url), what)).json();
  async function post(path, body, what) {
    return (await check(await session.fetch(`${API}${path}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }), what)).json();
  }

  return {
    /** The mailbox's labels. Needs metadata or readonly. */
    async labels() { need('metadata', 'readonly'); return (await getJson(`${API}/labels`, 'list labels')).labels || []; },
    /** list({ labelIds, q, max, page }) -> { messages: [{ id, threadId }], next }. q (search) needs readonly. */
    async list({ labelIds = [], q, max = 25, page } = {}) {
      need('metadata', 'readonly');
      if (q !== undefined && !session.has('readonly')) throw new GoogleApiError(0, 'search needs Gmail permission: readonly (Gmail does not allow q with metadata)');
      if (!Number.isInteger(max) || max < 1 || max > 500) throw new GoogleApiError(0, 'max must be 1 to 500');
      const u = new URL(`${API}/messages`);
      u.searchParams.set('maxResults', String(max));
      for (const l of labelIds) u.searchParams.append('labelIds', id(l));
      if (q !== undefined) u.searchParams.set('q', noBreak(q, 'the search'));
      if (page) u.searchParams.set('pageToken', noBreak(page, 'the page token'));
      const r = await getJson(u.href, 'list messages');
      return { messages: (r.messages || []).map((m) => ({ id: m.id, threadId: m.threadId })), next: r.nextPageToken || null };
    },
    /** get(id) -> headers only (metadata); get(id, { full: true }) -> the whole message, needs readonly. */
    async get(messageId, { full = false } = {}) {
      const u = new URL(`${API}/messages/${id(messageId)}`);
      if (full) { need('readonly'); u.searchParams.set('format', 'full'); } else {
        need('metadata', 'readonly'); u.searchParams.set('format', 'metadata');
        for (const h of HEADERS) u.searchParams.append('metadataHeaders', h);
      }
      const m = await getJson(u.href, 'read message');
      return { id: m.id, threadId: m.threadId, labelIds: m.labelIds || [], snippet: m.snippet, headers: headerMap(m.payload), ...(full ? { payload: m.payload } : {}) };
    },
    /** send({ to, cc, subject, text }) -> { id, threadId }. Needs send. Plain text only. */
    async send({ to, cc, subject, text }) {
      need('send');
      const r = await post('/messages/send', { raw: b64url(message({ to, cc, subject, text })) }, 'send message');
      return { id: r.id, threadId: r.threadId };
    },
    /** reply(original from get(), text): to its Reply-To or From, same thread, In-Reply-To and References set. Needs send. */
    async reply(original, text) {
      need('send');
      const h = original?.headers || {};
      const to = h['reply-to'] || h.from;
      if (!to || !original?.threadId) throw new GoogleApiError(0, 'reply needs a message from get() (its headers and thread)');
      const subject = /^re:/i.test(h.subject || '') ? h.subject : `Re: ${h.subject || ''}`;
      const extra = [];
      if (h['message-id']) extra.push(['In-Reply-To', h['message-id']], ['References', [h.references, h['message-id']].filter(Boolean).join(' ')]);
      const r = await post('/messages/send', { raw: b64url(message({ to, subject, text, extra })), threadId: id(original.threadId) }, 'send reply');
      return { id: r.id, threadId: r.threadId };
    },
  };
}
