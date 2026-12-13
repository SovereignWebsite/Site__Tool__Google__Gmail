// The Connect page: sign in, then one permission per feature. Text only (textContent), never innerHTML.
import { createSession } from '../gmail-session.mjs';
const cfg = window.GMAIL_CONFIG || {};
const make = (remember) => createSession({ clientId: cfg.clientId, domain: cfg.domain, remember });
// Remember (opt-in, G17 v0.7.0): this session never signs in; it only reads and clears what this browser keeps
// (the email and permission names, never the token).
const memory = make(true);
const $ = (id) => document.getElementById(id);
function recall() {
  let k = null;
  try { k = cfg.clientId ? memory.remembered() : null; } catch { k = null; }
  $('remembered-email').textContent = k ? `Remembered: ${k.email}` : '';
  $('remembered').hidden = !k;
  $('remember').checked = !!k;
  return k;
}
let s = make(!!recall());
const say = (m, err) => { $('status').textContent = m || ''; $('status').className = 'status' + (err ? ' err' : ''); };
function show() {
  const on = s.isSignedIn();
  $('signin').hidden = on; $('signout').hidden = !on;
  $('remember').disabled = on; $('forget').disabled = on;
  $('who').textContent = on ? `Signed in as ${s.email()}.` : '';
  for (const n of ['metadata', 'readonly', 'send']) { const b = $('g-' + n); b.disabled = !on || s.has(n); if (s.has(n)) b.textContent = b.textContent.replace(/^Allow /, 'Allowed: '); }
  $('inbox').disabled = !(s.has('metadata') || s.has('readonly'));
}
const act = (p, ok) => p.then((r) => { say(ok(r)); show(); }, (e) => { say(e.message, true); show(); });
if (!cfg.clientId) { $('notready').hidden = false; $('signin').disabled = true; }
$('signin').addEventListener('click', () => act(s.signIn(), (r) => `Connected as ${r.email}.`));
$('signout').addEventListener('click', () => { const p = s.signOut(); memory.forget(); s = make(!!recall()); act(p, () => 'Signed out, and the token revoked at Google.'); });
// Unticking forgets at once; ticking keeps nothing until the next sign-in.
$('remember').addEventListener('change', () => { if (s.isSignedIn()) return; if (!$('remember').checked) { memory.forget(); recall(); } s = make($('remember').checked); });
$('forget').addEventListener('click', () => { if (s.isSignedIn()) return; memory.forget(); recall(); s = make(false); say('This browser no longer remembers the account.'); $('remember').focus(); });
for (const n of ['metadata', 'readonly', 'send']) $('g-' + n).addEventListener('click', () => act(s.grant([n]), () => 'Permission added.'));
$('inbox').addEventListener('click', () => act(s.fetch('https://gmail.googleapis.com/gmail/v1/users/me/labels/INBOX').then(async (r) => { if (!r.ok) throw new Error(`Gmail said ${r.status}`); return r.json(); }), (l) => `Inbox: ${l.messagesTotal} messages, ${l.messagesUnread} unread.`));
show();
