// The Connect page: sign in, then one permission per feature. Text only (textContent), never innerHTML.
import { createSession } from '../gmail-session.mjs';
const cfg = window.GMAIL_CONFIG || {};
const s = createSession({ clientId: cfg.clientId, domain: cfg.domain });
const $ = (id) => document.getElementById(id);
const say = (m, err) => { $('status').textContent = m || ''; $('status').className = 'status' + (err ? ' err' : ''); };
function show() {
  const on = s.isSignedIn();
  $('signin').hidden = on; $('signout').hidden = !on;
  $('who').textContent = on ? `Signed in as ${s.email()}.` : '';
  for (const n of ['metadata', 'readonly', 'send']) { const b = $('g-' + n); b.disabled = !on || s.has(n); if (s.has(n)) b.textContent = b.textContent.replace(/^Allow /, 'Allowed: '); }
  $('inbox').disabled = !(s.has('metadata') || s.has('readonly'));
}
const act = (p, ok) => p.then((r) => { say(ok(r)); show(); }, (e) => { say(e.message, true); show(); });
if (!cfg.clientId) { $('notready').hidden = false; $('signin').disabled = true; }
$('signin').addEventListener('click', () => act(s.signIn(), (r) => `Connected as ${r.email}.`));
$('signout').addEventListener('click', () => act(s.signOut(), () => 'Signed out, and the token revoked at Google.'));
for (const n of ['metadata', 'readonly', 'send']) $('g-' + n).addEventListener('click', () => act(s.grant([n]), () => 'Permission added.'));
$('inbox').addEventListener('click', () => act(s.fetch('https://gmail.googleapis.com/gmail/v1/users/me/labels/INBOX').then(async (r) => { if (!r.ok) throw new Error(`Gmail said ${r.status}`); return r.json(); }), (l) => `Inbox: ${l.messagesTotal} messages, ${l.messagesUnread} unread.`));
show();
