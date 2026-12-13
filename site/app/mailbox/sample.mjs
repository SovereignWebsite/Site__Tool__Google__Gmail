// Fictional community garden mail. This adapter never loads Google or contacts a recipient.
import { labelChange, replyAllFields, replyFields, validateDraft } from './mail.mjs';

const me = 'demo.user@mailbox.example.org';
const labels = [
  ['INBOX', 'Inbox'], ['SENT', 'Sent'], ['STARRED', 'Starred'], ['UNREAD', 'Unread'],
  ['Label_1', 'Garden'], ['Label_2', 'Workshops'],
].map(([id, name]) => ({ id, name, type: id.startsWith('Label_') ? 'user' : 'system' }));

// Newest first. Space the examples across the past week.
function examples() {
  const rows = [
    ['Maya', 'Saturday seed swap', 'Can you bring the seed envelopes on Saturday?\n\nWe have beans, peas and sunflower seeds ready. I can put the tables out at ten.\n\nThanks,\nMaya', 'INBOX UNREAD STARRED Label_2'],
    ['Idris', 'The first shoots are up', 'The winter lettuce is through in bed four. Look under the fleece when you next come by.\n\nIdris', 'INBOX UNREAD Label_1'],
    ['Lou', 'Keys for the community hall', 'I can hand over the keys at the library on Friday afternoon. Would four suit you?\n\nLou', 'INBOX UNREAD Label_2'],
    ['Rafi', 'Tool library hours', 'The shed will open at nine this weekend. Please return the tools by three so we can oil the handles.', 'INBOX STARRED Label_1'],
    ['Nina', 'A sign for the herb bed', 'The new sign reads “Help yourself to a sprig”. I left space for the names of the herbs.', 'INBOX Label_1'],
    ['Maya', 'Workshop volunteers', 'I can take the first shift. Can you cover the last hour?', 'SENT Label_2'],
    ['Idris', 'Watering rota', 'We can skip the outdoor beds this week after all that rain. The greenhouse still needs a visit on Thursday.', 'INBOX Label_1'],
    ['Lou', 'Printing the handouts', 'The library has enough recycled paper for twenty copies of the planting guide.', 'INBOX Label_2'],
    ['Nina', 'Compost delivery', 'The bags arrived early. I stacked them inside the gate, clear of the path.', 'INBOX Label_1'],
    ['Rafi', 'Spare plant pots', 'I put a crate of clean pots on the bench by the tap. Take as many as you need.', 'SENT Label_1'],
    ['Maya', 'Tea and biscuits', 'I have the kettle and mugs. Could someone bring oat milk?', 'INBOX Label_2'],
    ['Lou', 'Room layout', 'The hall has six folding tables and a clear route from the entrance to the garden. We can use both doors.', 'INBOX Label_2'],
    ['Rafi', 'Repairs to the gate', 'I fitted the new latch this afternoon. The old key still works.', 'INBOX Label_1'],
    ['Nina', 'A place for the pollinator patch', 'How about the sunny strip along the fence? We can leave a path to the shed.', 'INBOX STARRED Label_1'],
    ['Idris', 'Garden meeting notes', 'We agreed to build two raised beds. Next month we will choose the first crops together.', 'INBOX Label_1'],
    ['Maya', 'Saturday seed swap', 'I have the seed labels ready. What else should I bring on Saturday?', 'SENT Label_2'],
  ];
  const now = Date.now();
  return rows.map(([name, subject, text, tags], index) => {
    const id = `sample-${index + 1}`;
    const labelIds = tags.split(' ');
    const contact = `${name} <${name.toLowerCase()}@garden.example.org>`;
    const [from, to] = labelIds.includes('SENT') ? [me, contact] : [contact, me];
    const date = new Date(now - (index * 10 + 1) * 3600000).toUTCString();
    // Give the first message a conversation to read before any simulated sends.
    const threadId = index === 0 ? `sample-${rows.length}` : id;
    const headers = { from, to, subject, date, 'message-id': `<${id}@garden.example.org>` };
    if (threadId !== id) headers['in-reply-to'] = `<${threadId}@garden.example.org>`;
    // Copy two neighbours on the first message so Reply all has a Cc to show.
    if (index === 0) headers.cc = 'Lou <lou@garden.example.org>, "Idris, Garden" <idris@garden.example.org>';
    return { id, threadId, labelIds, headers, text };
  });
}

// A small subset of Gmail search. Ordinary words can also match the body.
function matches(message, terms) {
  const { from, to, subject } = message.headers;
  return terms.every((term) => {
    const [, field, value] = /^(?:(from|to|subject|is):)?(.*)$/s.exec(term.replaceAll('"', ''));
    if (field === 'is') return message.labelIds.includes(value.toUpperCase());
    const source = field ? message.headers[field] : [from, to, subject, message.text].join(' ');
    return source.toLowerCase().includes(value);
  });
}

export function createSample() {
  let messages = [];
  let originals = new WeakMap();
  let serial = 0;
  const drafts = new Map(); // draft id -> message id
  const grants = new Set();
  const email = () => messages.length ? me : '';
  const has = (name) => grants.has(name);
  function need(name) {
    if (!email()) throw new Error('Open the sample mailbox first.');
    if (!has(name) && !(name === 'metadata' && has('readonly'))) throw new Error(`Sample permission needed: ${name}.`);
  }

  // Return the same shape as the live adapter. Metadata never includes a body or snippet.
  function view(message, full = false) {
    const { id, threadId, labelIds, headers, text } = message;
    const result = Object.freeze({
      id, threadId, labelIds: Object.freeze([...labelIds]), headers: Object.freeze({ ...headers }),
      ...(full ? { text } : {}),
    });
    originals.set(result, message);
    return result;
  }

  function mine(message) {
    const original = originals.get(message);
    if (!original) throw new Error('Choose a message from this sample mailbox.');
    return original;
  }
  function bin(message, into) {
    need('modify');
    const original = mine(message);
    original.labelIds = original.labelIds.filter((l) => l !== 'TRASH').concat(into ? ['TRASH'] : []);
    return { id: original.id, labelIds: [...original.labelIds] };
  }

  function save(draft, original, cc = []) {
    const { to, subject, text, cc: typed = [] } = validateDraft(draft);
    if (!cc.length) cc = typed;
    const id = `sample-${++serial}`;
    const threadId = original?.threadId ?? id;
    const headers = { from: me, to, subject, date: new Date().toUTCString(), 'message-id': `<${id}@mailbox.example.org>` };
    if (cc.length) headers.cc = cc.join(', ');
    if (original) headers['in-reply-to'] = original.headers['message-id'];
    const labelIds = to.toLowerCase() === me ? ['SENT', 'INBOX'] : ['SENT'];
    messages.unshift({ id, threadId, headers, text, labelIds });
    return { id, threadId };
  }

  return {
    email, has,
    isSignedIn: () => Boolean(email()),
    async signIn() {
      if (!email()) messages = examples();
      serial = Math.max(serial, messages.length);
      grants.clear();
      originals = new WeakMap();
      return { email: me };
    },
    async grant(name) {
      if (!email()) throw new Error('Open the sample mailbox first.');
      if (!['metadata', 'readonly', 'send', 'modify'].includes(name)) throw new Error('Unknown sample permission.');
      grants.add(name);
      return { email: me };
    },
    async signOut() {
      messages = [];
      originals = new WeakMap();
      drafts.clear();
      grants.clear();
    },
    async labels() {
      need('metadata');
      return labels.map((label) => ({ ...label }));
    },
    async list({ labelIds = ['INBOX'], q, page, max = 20 } = {}) {
      need(q?.trim() ? 'readonly' : 'metadata');
      if (!Number.isInteger(max) || max < 1 || max > 500) throw new Error('Page size must be between 1 and 500.');
      const terms = q?.toLowerCase().match(/(?:\w+:)?"[^"]*"|\S+/g) ?? [];
      // As in Gmail, the Bin shows only when asked for by name.
      const rows = messages.filter((m) => labelIds.every((id) => m.labelIds.includes(id)) &&
        (labelIds.includes('TRASH') || !m.labelIds.includes('TRASH')) && matches(m, terms));
      const start = page ? rows.findIndex((m) => m.id === page) : 0;
      if (start < 0) throw new Error('This sample page is unavailable. Start again on the first page.');
      return { messages: rows.slice(start, start + max).map((m) => view(m)), next: rows[start + max]?.id ?? null };
    },
    async get(id) {
      need('readonly');
      const message = messages.find((m) => m.id === id);
      if (!message) throw new Error('Sample message not found.');
      return view(message, true);
    },
    async thread(threadId) {
      need('readonly');
      const rows = messages.filter((message) => message.threadId === threadId);
      if (!rows.length) throw new Error('Sample conversation not found.');
      return rows.reverse().map((message) => view(message, true));
    },
    async send(draft) {
      need('send');
      return save(draft);
    },
    async reply(message, text) {
      need('send');
      const original = mine(message);
      return save({ ...replyFields(original), text }, original);
    },
    async replyAll(message, text, reviewed) {
      need('send');
      const original = mine(message);
      const { to, cc, subject } = replyAllFields(original, me);
      if (!Array.isArray(reviewed) || reviewed.join() !== cc.join()) throw new Error('The recipients changed. Review the reply again.');
      return save({ to, subject, text }, original, cc);
    },
    // Managing mail, simulated: labels change on this page only.
    async setLabels(message, { add = [], remove = [] } = {}) {
      need('modify');
      const original = mine(message);
      const change = labelChange(add, remove);
      original.labelIds = [...original.labelIds.filter((l) => !change.remove.includes(l)), ...change.add.filter((l) => !original.labelIds.includes(l))];
      return { id: original.id, labelIds: [...original.labelIds] };
    },
    async trash(message) { return bin(message, true); },
    async untrash(message) { return bin(message, false); },
    // Drafts, simulated: kept on this page only, in Drafts, until sent.
    async saveDraft(fields, draftId) {
      need('modify');
      const { to, subject, text, cc = [] } = validateDraft(fields);
      const headers = { from: me, to, subject, date: new Date().toUTCString() };
      if (cc.length) headers.cc = cc.join(', ');
      if (draftId) {
        const message = messages.find((m) => m.id === drafts.get(draftId));
        if (!message) throw new Error('This draft was not found. It may have been sent or deleted.');
        Object.assign(message, { headers, text });
        return { id: draftId };
      }
      const id = `sample-${++serial}`;
      messages.unshift({ id, threadId: id, headers, text, labelIds: ['DRAFT'] });
      drafts.set('draft-' + id, id);
      return { id: 'draft-' + id };
    },
    async findDraft(message) {
      need('modify');
      const original = mine(message);
      for (const [draftId, id] of drafts) {
        if (id !== original.id) continue;
        const { to, cc, subject } = original.headers;
        return { id: draftId, to, cc: cc ? cc.split(', ') : [], subject, text: original.text };
      }
      throw new Error('This draft was not found. It may have been sent or deleted.');
    },
    async sendDraft(draftId, reviewed) {
      need('modify');
      const index = messages.findIndex((m) => m.id === drafts.get(draftId));
      if (index < 0) throw new Error('This draft was not found. It may have been sent or deleted.');
      const sent = save(reviewed);
      messages.splice(messages.findIndex((m) => m.id === drafts.get(draftId)), 1);
      drafts.delete(draftId);
      return sent;
    },
  };
}
