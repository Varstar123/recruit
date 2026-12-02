import { ensureParticipantSession, isSupabaseConfigured, supabase } from './supabase.js';

const questions = [
  'The Scouts are calling roll before the gates open. How many Attack on Titan characters can you name before the alarm sounds?',
  'You are Mikasa. A Titan has cornered a Scout beyond the walls. Your blades are cracked, your gas is nearly gone, and Eren is calling from the opposite direction. What do you do?',
  'The battle falls quiet. Eren turns to you as the walls crumble: What am I to you?',
  'Beyond the sea, Eren sees a world larger than any cage. What vow does he make to himself?',
  'The walls are open, but freedom comes with a price. What does freedom mean to you?',
  "Your squad is surrounded and time is running out. Which Scout would you trust with everyone's lives, and why?",
  'The gate is breached. You have one choice: flee, fight, or protect someone. What do you choose?',
  'One Titan power could change the fate of the mission. Which would you choose, and how would you use it?',
  "Reiner's secret is finally revealed. What moment makes you see him differently?",
  'The Scouts are preparing to ride beyond the walls. Do you join them, knowing you may not return?',
  'When the dust settled, one scene stayed with you. Which moment still haunts or inspires you?',
  'Armin has seen the world beyond the sea. What is the first thing you ask him?',
  'Everyone is losing hope. Who steps forward with the greatest courage, and what makes their choice matter?',
  'You can rewrite one moment before the final battle. What do you change, and who do you save?',
  'You are sent on a mission beyond the walls. Which squad do you want at your side when the signal flare goes up?',
  'The Wings of Freedom rise over the battlefield. What do they mean to you when the mission seems impossible?',
  'A trusted ally makes an unforgivable choice. Which character surprises you most as their true motives emerge?',
  'You can undo one decision in the story, but every change has a cost. What do you change?',
  'Someone inside the walls has given up. What would you say to make them stand again?',
  'There is time to uncover one secret before the expedition. Which mystery do you pursue?',
  'The truth could save your people or destroy everything you believe. Do you choose to learn it?',
  'In a world where betrayal can come from anyone, what does loyalty mean to you?'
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
const startButton = document.querySelector('#startButton');
const landingStatus = document.querySelector('#landingStatus');
const connectionStatus = document.querySelector('#connectionStatus');
const typedEntries = [];
let participantId = null;
let starting = false;
let draftTimer = null;
const questionSetVersion = 'expedition-questions-v5';
if (sessionStorage.getItem('aot-question-version') !== questionSetVersion) {
  sessionStorage.setItem('aot-question-version', questionSetVersion);
  sessionStorage.setItem('aot-turn', '0');
  sessionStorage.removeItem('aot-session-id');
}
let turn = Number(sessionStorage.getItem('aot-turn') || 0);
let locked = false;
let sessionId = sessionStorage.getItem('aot-session-id');

if (!sessionId) {
  sessionId = crypto.randomUUID();
  sessionStorage.setItem('aot-session-id', sessionId);
}

function participantLabel() {
  return `Scout-${sessionId.slice(0, 6).toUpperCase()}`;
}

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
  const savedEntries = JSON.parse(sessionStorage.getItem(`aot-typed-${turn}`) || '[]');
  typedEntries.splice(0, typedEntries.length, ...savedEntries);
}

function setActivePage() {
  landing.classList.remove('active');
  questionPage.classList.add('active');
  setQuestion();
  input.focus();
}

function advanceQuestion() {
  turn += 1;
  sessionStorage.setItem('aot-turn', String(turn));
  locked = false;
  form.reset();
  input.readOnly = false;
  submitButton.disabled = false;
  submitButton.textContent = 'Submit answer';
  connectionStatus.textContent = '';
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
    username: participantLabel(),
    question: questionText.textContent,
    typed_text: typedEntries.join(''),
    status: 'typing'
  }, { onConflict: 'participant_id,session_id,question_no' });
  if (error) throw error;
}

updateStartState();

startButton.addEventListener('click', async () => {
  landingStatus.textContent = '';
  if (!isSupabaseConfigured) {
    landingStatus.textContent = 'The response service is not configured yet. Please try again later.';
    return;
  }
  starting = true;
  startButton.disabled = true;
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

  try {
    const key = responseKey(questionNo);
    const draft = await supabase.from('responses').upsert({
      ...key,
      username: participantLabel(),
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
    advanceQuestion();
  } catch (error) {
    completeStatus.querySelector('h2').textContent = 'Could not confirm save.';
    completeStatus.querySelector('p').textContent = `This answer is locked to prevent duplicate submissions. Check your connection or ask the admin to verify it. (${error.message})`;
    document.querySelector('#nextButton').hidden = true;
    completeStatus.classList.add('visible');
  }
});
