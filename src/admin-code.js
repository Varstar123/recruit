const gate = document.querySelector('#gate');
const results = document.querySelector('#results');
const loginForm = document.querySelector('#loginForm');
const loginButton = document.querySelector('#loginButton');
const status = document.querySelector('#status');
const rows = document.querySelector('#rows');
const empty = document.querySelector('#empty');
const count = document.querySelector('#count');
let pollTimer;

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
  const response = await fetch('/api/admin-responses', { credentials: 'same-origin', cache: 'no-store' });
  if (response.status === 401) {
    clearInterval(pollTimer);
    results.classList.remove('visible');
    gate.hidden = false;
    showMessage('Session expired. Enter the code again.');
    return false;
  }
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(payload.error || 'Could not load responses.');
  renderRows(payload.responses || []);
  return true;
}

async function unlock() {
  gate.hidden = true;
  results.classList.add('visible');
  showMessage('');
  try {
    if (await loadRows()) pollTimer = setInterval(() => loadRows().catch((error) => showMessage(error.message)), 2500);
  } catch (error) {
    results.classList.remove('visible');
    gate.hidden = false;
    showMessage(error.message);
  }
}

loginForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  loginButton.disabled = true;
  showMessage('Checking code…');
  try {
    const response = await fetch('/api/admin-auth', {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ code: document.querySelector('#code').value })
    });
    const payload = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(payload.error || 'Could not verify code.');
    document.querySelector('#code').value = '';
    await unlock();
  } catch (error) {
    showMessage(error.message);
  } finally {
    loginButton.disabled = false;
  }
});

document.querySelector('#logout').addEventListener('click', async () => {
  clearInterval(pollTimer);
  await fetch('/api/admin-auth', { method: 'DELETE', credentials: 'same-origin' });
  rows.replaceChildren();
  results.classList.remove('visible');
  gate.hidden = false;
  showMessage('Signed out.');
});

loadRows().then((authorized) => {
  if (authorized) {
    gate.hidden = true;
    results.classList.add('visible');
    pollTimer = setInterval(() => loadRows().catch((error) => showMessage(error.message)), 2500);
  }
}).catch(() => {});
