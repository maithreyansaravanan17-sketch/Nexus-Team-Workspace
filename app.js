import { createClient } from 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/dist/esm/index.js';

const SUPABASE_URL = 'https://mvcfkncdmyerehkzglau.supabase.co';
const SUPABASE_ANON_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Im12Y2ZrbmNkbXllcmVoa3pnbGF1Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3Nzg3MzMzMjMsImV4cCI6MjA5NDMwOTMyM30.zLAbFt9yE8rUKDHQo8FU3b4qAi3QLzYxd5rgJM6e5NQ';

export const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY);

// ─── UI Helpers ───────────────────────────────────────────────────────────────
function showToast(msg) {
  if (typeof window.toast === 'function') { window.toast(msg); return; }
  const el = document.getElementById('toast-txt');
  const t  = document.getElementById('toast');
  if (!el || !t) return;
  el.textContent = msg;
  t.classList.add('on');
  clearTimeout(t._t);
  t._t = setTimeout(() => t.classList.remove('on'), 2600);
}

// ─── Auth ─────────────────────────────────────────────────────────────────────
export async function doSignIn() {
  const email    = document.getElementById('si-email').value.trim();
  const password = document.getElementById('si-pw').value;
  if (!email || !password) { showToast('Please fill in all fields'); return; }

  const { data, error } = await supabase.auth.signInWithPassword({ email, password });
  if (error) { showToast('❌ ' + error.message); return; }

  const user = data.user;
  const name = user.user_metadata?.full_name
    || email.split('@')[0].replace(/\./g, ' ').replace(/\b\w/g, c => c.toUpperCase());

  window.S.user = { name, email, id: user.id };
  window.launch();
}

export async function doSignUp() {
  const name     = document.getElementById('su-name').value.trim();
  const email    = document.getElementById('su-email').value.trim();
  const password = document.getElementById('su-pw').value;
  const confirm  = document.getElementById('su-cpw').value;

  if (!name || !email || !password || !confirm) { showToast('Please fill in all fields'); return; }
  if (password !== confirm)  { showToast('Passwords do not match'); return; }
  if (password.length < 6)   { showToast('Password must be at least 6 characters'); return; }

  const { error } = await supabase.auth.signUp({
    email,
    password,
    options: { data: { full_name: name } }
  });

  if (error) { showToast('❌ ' + error.message); return; }
  showToast('✅ Check your inbox to confirm, then sign in.');
}

export async function doSignOut() {
  await supabase.auth.signOut();
  location.reload();
}

// ─── Session restore on page load ─────────────────────────────────────────────
export async function restoreSession() {
  const { data: { session } } = await supabase.auth.getSession();
  if (!session) return;

  const user = session.user;
  const name = user.user_metadata?.full_name
    || user.email.split('@')[0].replace(/\./g, ' ').replace(/\b\w/g, c => c.toUpperCase());

  window.S.user = { name, email: user.email, id: user.id };
  window.launch();
}

// ─── Realtime Chat (Supabase Broadcast) ───────────────────────────────────────
let chatChannel = null;

export function initRealtimeChat() {
  if (!window.S?.user) return;

  chatChannel = supabase.channel('nexus-chat', {
    config: { broadcast: { self: false } }
  });

  chatChannel
    .on('broadcast', { event: 'message' }, ({ payload }) => {
      receiveRealtimeMessage(payload);
    })
    .subscribe();

  // Seed a General chat room if none exist
  if (!window.S.chats.length) {
    window.S.chats.push({ id: 1, name: 'General', messages: [] });
    window.S.currentChat = 1;
  }
}

function receiveRealtimeMessage(payload) {
  if (payload.from === window.S?.user?.name) return; // already added locally

  let chat = window.S.chats.find(c => c.id === payload.chatId);
  if (!chat) {
    chat = { id: payload.chatId, name: payload.chatName || 'General', messages: [] };
    window.S.chats.push(chat);
  }

  chat.messages.push({ from: payload.from, text: payload.text, time: payload.time });

  if (document.getElementById('pg-chat').classList.contains('on')) {
    if (typeof window.renderChat === 'function') window.renderChat();
  }
  if (typeof window.addNotification === 'function') {
    window.addNotification('chat', `New message from ${payload.from}`, payload.text);
  }
}

export function sendRealtimeMessage(chatId, text) {
  if (!chatChannel) return;
  const chat = window.S.chats.find(c => c.id === chatId);
  const payload = {
    chatId,
    chatName: chat?.name || 'General',
    from: window.S.user?.name || 'You',
    text,
    time: new Date().toLocaleTimeString()
  };
  chatChannel.send({ type: 'broadcast', event: 'message', payload });
}

// ─── DB persistence ───────────────────────────────────────────────────────────
const AVATARS = [
  ['#dbeafe','#1e40af'],['#dcfce7','#166534'],
  ['#fce7f3','#9d174d'],['#ede9fe','#5b21b6'],
  ['#fef3c7','#92400e'],['#fee2e2','#991b1b'],
];

function dbToMeeting(r) {
  return { id: r.id, title: r.title, date: r.date, time: r.time,
           duration: r.duration || '1 hour', link: r.link || '', notes: r.notes || '', live: false };
}
function dbToIssue(r) {
  return { id: r.id, title: r.title, type: r.type, priority: r.priority,
           assignee: r.assignee || '', desc: r.description || '',
           status: r.status, created: r.created_at };
}
function dbToMember(r) {
  const idx = (parseInt(String(r.id).replace(/-/g,'').slice(-4), 16) || 0) % AVATARS.length;
  return { id: r.id, name: r.name, email: r.email, role: r.role, col: AVATARS[idx] };
}
function dbToCard(r) {
  return { id: r.id, title: r.title, priority: r.priority, assignee: r.assignee || '' };
}

export async function dbLoadAll() {
  if (!window.S?.user?.id) return;
  const uid = window.S.user.id;

  const [m, i, t, k] = await Promise.all([
    supabase.from('meetings').select('*').eq('user_id', uid).order('date'),
    supabase.from('issues').select('*').eq('user_id', uid).order('created_at'),
    supabase.from('team_members').select('*').eq('user_id', uid),
    supabase.from('kanban_cards').select('*').eq('user_id', uid),
  ]);

  if (!m.error && m.data) window.S.meetings = m.data.map(dbToMeeting);
  if (!i.error && i.data) window.S.issues   = i.data.map(dbToIssue);
  if (!t.error && t.data) window.S.team     = t.data.map(dbToMember);

  if (!k.error && k.data) {
    const kb = { todo: [], inprogress: [], review: [], done: [] };
    for (const c of k.data) {
      const col = c.column_name || 'todo';
      if (kb[col]) kb[col].push(dbToCard(c));
    }
    window.S.kanban = kb;
  }

  if (typeof window.renderAll    === 'function') window.renderAll();
  if (typeof window.renderKanban === 'function') {
    if (document.getElementById('pg-kanban').classList.contains('on')) window.renderKanban();
  }
}

export async function dbAddMeeting(m) {
  const { data, error } = await supabase.from('meetings').insert({
    user_id: window.S.user.id, title: m.title, date: m.date,
    time: m.time, duration: m.duration, link: m.link, notes: m.notes
  }).select().single();
  if (error) { console.error(error); showToast('❌ Could not save meeting'); return null; }
  return dbToMeeting(data);
}

export async function dbAddIssue(i) {
  const { data, error } = await supabase.from('issues').insert({
    user_id: window.S.user.id, title: i.title, type: i.type,
    priority: i.priority, assignee: i.assignee, description: i.desc, status: 'Open'
  }).select().single();
  if (error) { console.error(error); showToast('❌ Could not save issue'); return null; }
  return dbToIssue(data);
}

export async function dbUpdateIssueStatus(id, status) {
  const { error } = await supabase.from('issues')
    .update({ status }).eq('id', id).eq('user_id', window.S.user.id);
  if (error) console.error('Status update failed:', error);
}

export async function dbAddMember(m) {
  const { data, error } = await supabase.from('team_members').insert({
    user_id: window.S.user.id, name: m.name, email: m.email, role: m.role
  }).select().single();
  if (error) { console.error(error); showToast('❌ Could not save member'); return null; }
  return dbToMember(data);
}

export async function dbAddKanbanCard(card, column) {
  const { data, error } = await supabase.from('kanban_cards').insert({
    user_id: window.S.user.id, title: card.title,
    priority: card.priority, assignee: card.assignee, column_name: column
  }).select().single();
  if (error) { console.error(error); showToast('❌ Could not save card'); return null; }
  return dbToCard(data);
}

export async function dbMoveKanbanCard(id, targetCol) {
  const { error } = await supabase.from('kanban_cards')
    .update({ column_name: targetCol }).eq('id', id).eq('user_id', window.S.user.id);
  if (error) console.error('Move card failed:', error);
}

// ─── Expose to window for HTML inline handlers ────────────────────────────────
window.doSignIn  = doSignIn;
window.doSignUp  = doSignUp;
window.doSignOut = doSignOut;
// ------- github auth ----------
export async function doGithubSignIn() {
  const { error } = await supabase.auth.signInWithOAuth({
    provider: 'github',
    options: { redirectTo: window.location.origin }
  });
  if (error) showToast('❌ ' + error.message);
}
window.doGithubSignIn = doGithubSignIn;
