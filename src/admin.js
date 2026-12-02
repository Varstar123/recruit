import { isSupabaseConfigured, supabase } from './supabase.js';

const gate = document.querySelector('#gate');
const results = document.querySelector('#results');
const loginForm = document.querySelector('#loginForm');
const loginButton = document.querySelector('#loginButton');
const status = document.querySelector('#status');
const rows = document.querySelector('#rows');
const empty = document.querySelector('#empty');
const count = document.querySelector('#count');
let responseChannel = null;

function showMessage(message) { status.textContent = message; }
function formatTimestamp(value) {
  if (!value) return '—';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : date.toLocaleString();
}

function renderRows(items) {
  rows.replaceChildren(...items.map((item) => {
    const tr = document.createElement('tr');
    const values = [item.username, formatTimestamp(item.submitted_at || item.updated_at), item.question, item.typed_text, item.final_answer || ''];
    values.forEach((value) => {
      const td = document.createElement('td');
      td.textContent = value || '';
      tr.append(td);
    });
    if (item.status === 'typing') {
      const badge = document.createElement('small');
      badge.className = 'typing';
      badge.textContent = 'Typing';
      tr.children[4].append(document.createElement('br'), badge);
    }
    return tr;
  }));
  count.textContent = `${items.length} ${items.length === 1 ? 'response' : 'responses'}`;
  empty.hidden = items.length > 0;
}

async function loadRows() {
  const { data, error } = await supabase
    .from('responses')
    .select('id,username,question,typed_text,final_answer,status,updated_at,submitted_at')
    .order('updated_at', { ascending: false })
    .limit(500);
  if (error) { showMessage(`Could not load responses: ${error.message}`); return; }
  renderRows(data || []);
}

async function openAdmin(user) {
  const { data: isAdmin, error } = await supabase.rpc('is_response_admin');
  if (error || !isAdmin) {
    await supabase.auth.signOut();
    showMessage(error ? `Admin check failed: ${error.message}` : 'This account is not on the response admin list.');
    return false;
  }
  gate.hidden = true;
  results.classList.add('visible');
  await loadRows();
  if (responseChannel) await supabase.removeChannel(responseChannel);
  responseChannel = supabase.channel('admin-response-feed')
    .on('postgres_changes', { event: '*', schema: 'public', table: 'responses' }, loadRows)
    .subscribe();
  return true;
}

if (!isSupabaseConfigured) {
  showMessage('Add the Supabase project URL and publishable key to the deployment environment.');
  loginButton.disabled = true;
} else {
  supabase.auth.getSession().then(({ data: { session }, error }) => {
    if (error) showMessage(error.message);
    else if (session) openAdmin(session.user);
  });
}

loginForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  if (!supabase) return;
  loginButton.disabled = true;
  showMessage('Signing in…');
  const { error } = await supabase.auth.signInWithPassword({
    email: document.querySelector('#email').value.trim(),
    password: document.querySelector('#password').value
  });
  if (error) {
    showMessage(error.message);
  } else {
    const { data: { user } } = await supabase.auth.getUser();
    const authorized = await openAdmin(user);
    if (authorized) showMessage('Live updates connected.');
  }
  loginButton.disabled = false;
});

document.querySelector('#logout').addEventListener('click', async () => {
  if (responseChannel) await supabase.removeChannel(responseChannel);
  await supabase.auth.signOut();
  results.classList.remove('visible');
  gate.hidden = false;
  showMessage('Signed out.');
});
