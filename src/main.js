import { ensureParticipantSession, isSupabaseConfigured, supabase } from './supabase.js';

const questions = [
  'What am I to you?',
  'Which vow did Eren make after seeing the outside world?',
  'What does freedom mean to you in the world of Attack on Titan?',
  'Which member of the Scout Regiment would you trust most, and why?',
  'What choice would you make if you stood before the walls?',
  'Which Titan power would you want to understand best?',
  'What moment changed how you saw Reiner?',
  'Would you have joined the Scouts or stayed inside the walls?',
  'Which scene from the series stayed with you the longest?',
  'What would you ask Armin about the world beyond the sea?',
  'Who showed the greatest courage when everything seemed lost?',
  'What would you protect if you had one chance to change the story?',
  'Which squad would you choose for a mission beyond the walls?',
  'What does the Wings of Freedom symbol mean to you?',
  'Which character surprised you the most as the story unfolded?',
  'If you could change one decision in the story, what would it be?',
  'What would you say to someone who had lost hope inside the walls?',
  'Which mystery would you have tried to uncover first?',
  'Would you choose the truth if it came at a great cost?',
  'What does loyalty look like in a world at war?'
];

const landing = document.querySelector('#landing');
const questionPage = document.querySelector('#questionPage');
const input = document.querySelector('#answerText');
const form = document.querySelector('#answerForm');
const submitButton = document.querySelector('#submitButton');
const questionText = document.querySelector('#questionText');
const completeStatus = document.querySelector('#completeStatus');
const setupStatus = document.querySelector('#setupStatus');
const statusText = setupStatus.querySelector('p');
const usernameInput = document.querySelector('#username');
const consent = document.querySelector('#consent');
const startButton = document.querySelector('#startButton');
const landingStatus = document.querySelector('#landingStatus');
const connectionStatus = document.querySelector('#connectionStatus');
const typedEntries = [];
let participantId = null;
let starting = false;
let turn = Number(sessionStorage.getItem('aot-turn') || 0);
let locked = false;
let draftTimer = null;
let sessionId = sessionStorage.getItem('aot-session-id');

if (!sessionId) {
  sessionId = crypto.randomUUID();
  sessionStorage.setItem('aot-session-id', sessionId);
}

usernameInput.value = sessionStorage.getItem('aot-username') || '';
function updateStartState() {
  startButton.disabled = starting;
}

function showSetupMessage(message) {
  statusText.textContent = message;
  setupStatus.classList.add('visible');
}

function sessionErrorMessage(error) {
  if (error?.code === 'anonymous_provider_disabled' || /anonymous.*sign.?in.*disabled/i.test(error?.message || '')) {
    return 'Anonymous sign-ins are disabled in Supabase. In Authentication → Sign In / Providers, enable Anonymous sign-ins, then press Submit again. Your answer will stay on this screen.';
  }
  return `Could not connect to the response service: ${error?.message || 'unknown error'}. Your answer will stay on this screen; press Submit to retry.`;
}

function setQuestion() {
  questionText.textContent = questions[turn % questions.length];
  typedEntries.splice(0, typedEntries.length, ...(JSON.parse(sessionStorage.getItem(`aot-typed-${turn}`) || '[]')));
}

function setActivePage() {
  landing.classList.remove('active');
  questionPage.classList.add('active');
  setQuestion();
  input.focus();
}

function responseKey(questionNo) {
  return { participant_id: participantId, session_id: sessionId, question_no: questionNo };
}

async function saveDraft(questionNo) {
  if (!supabase || !participantId || locked || typedEntries.length === 0) return;
  const { error } = await supabase.from('responses').upsert({
    ...responseKey(questionNo),
    username: usernameInput.value.trim(),
    question: questionText.textContent,
    typed_text: typedEntries.join(''),
    status: 'typing'
  }, { onConflict: 'participant_id,session_id,question_no' });
  if (error) throw error;
}

consent.addEventListener('change', updateStartState);
usernameInput.addEventListener('input', updateStartState);
updateStartState();

startButton.addEventListener('click', async () => {
  landingStatus.textContent = '';
  if (!usernameInput.value.trim()) {
    landingStatus.textContent = 'Enter a username to begin.';
    usernameInput.focus();
    return;
  }
  if (!consent.checked) {
    landingStatus.textContent = 'Check the consent box to begin.';
    consent.focus();
    return;
  }
  if (!isSupabaseConfigured) {
    landingStatus.textContent = 'The response service is not configured yet. Please try again later.';
    return;
  }
  starting = true;
  startButton.disabled = true;
  sessionStorage.setItem('aot-username', usernameInput.value.trim());
  connectionStatus.textContent = 'Opening the question…';
  setActivePage();
  try {
    const session = await ensureParticipantSession();
    participantId = session.user.id;
    connectionStatus.textContent = '';
  } catch (error) {
    connectionStatus.textContent = sessionErrorMessage(error);
  } finally {
    starting = false;
    updateStartState();
  }
});

document.querySelector('#backButton').addEventListener('click', () => {
  setupStatus.classList.remove('visible');
  questionPage.classList.remove('active');
  landing.classList.add('active');
});

document.querySelector('#nextButton').addEventListener('click', () => {
  completeStatus.classList.remove('visible');
  locked = false;
  form.reset();
  input.readOnly = false;
  submitButton.disabled = false;
  submitButton.textContent = 'Submit answer  ↗';
  setQuestion();
  input.focus();
});

input.addEventListener('input', (event) => {
  if (!event.inputType?.startsWith('insert') || !event.data) return;
  typedEntries.push(event.data);
  sessionStorage.setItem(`aot-typed-${turn}`, JSON.stringify(typedEntries));
  clearTimeout(draftTimer);
  draftTimer = setTimeout(() => {
    saveDraft(turn).catch((error) => console.error('Draft save failed:', error));
  }, 750);
});

form.addEventListener('submit', async (event) => {
  event.preventDefault();
  if (locked) return;
  const answer = input.value.trim();
  if (!answer) { input.focus(); return; }
  if (!supabase) {
    connectionStatus.textContent = 'The response service is not configured. Your answer will stay on this screen.';
    return;
  }

  if (!participantId) {
    submitButton.disabled = true;
    connectionStatus.textContent = 'Connecting to the response service…';
    try {
      const session = await ensureParticipantSession();
      participantId = session.user.id;
      connectionStatus.textContent = '';
    } catch (error) {
      connectionStatus.textContent = sessionErrorMessage(error);
      submitButton.disabled = false;
      return;
    }
  }

  locked = true;
  input.readOnly = true;
  submitButton.disabled = true;
  submitButton.textContent = 'Sealing…';
  clearTimeout(draftTimer);
  const questionNo = turn;
  turn += 1;
  sessionStorage.setItem('aot-turn', String(turn));

  try {
    const key = responseKey(questionNo);
    const draft = await supabase.from('responses').upsert({
      ...key,
      username: usernameInput.value.trim(),
      question: questionText.textContent,
      typed_text: typedEntries.join(''),
      status: 'typing'
    }, { onConflict: 'participant_id,session_id,question_no' });
    if (draft.error) throw draft.error;

    const submitted = await supabase.from('responses').update({
      final_answer: answer,
      status: 'submitted'
    }).match(key).eq('status', 'typing');
    if (submitted.error) throw submitted.error;
    submitButton.textContent = 'Answer submitted ✓';
    completeStatus.classList.add('visible');
  } catch (error) {
    completeStatus.querySelector('h2').textContent = 'Could not confirm save.';
    completeStatus.querySelector('p').textContent = `This answer is locked to prevent duplicate submissions. Check your connection or ask the admin to verify it. (${error.message})`;
    document.querySelector('#nextButton').hidden = true;
    completeStatus.classList.add('visible');
  }
});
